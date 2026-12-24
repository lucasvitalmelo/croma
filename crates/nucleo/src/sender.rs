use crate::artnet;
use crate::mixer::Frames;
use std::io;
use std::net::{Ipv4Addr, SocketAddrV4, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

/// 40 quadros por segundo.
pub const PERIOD: Duration = Duration::from_millis(25);

/// Laço que transmite sem depender de quem produz os valores.
/// Para quando é descartado, sem enviar nada a mais.
pub struct Sender {
    stop: Arc<AtomicBool>,
    error: Arc<Mutex<Option<String>>>,
    thread: Option<JoinHandle<()>>,
}

impl Sender {
    pub fn start(
        local: Ipv4Addr,
        target: SocketAddrV4,
        universes: [u16; 2],
        mut frames: impl FnMut() -> Frames + Send + 'static,
    ) -> io::Result<Self> {
        let socket = UdpSocket::bind((local, 0))?;
        socket.set_broadcast(true)?;
        let stop = Arc::new(AtomicBool::new(false));
        let stopped = stop.clone();
        let error = Arc::new(Mutex::new(None));
        let last_error = error.clone();
        let thread = thread::spawn(move || {
            let mut sequence = 1u8;
            let mut next = Instant::now();
            while !stopped.load(Ordering::Relaxed) {
                let current = frames();
                let mut failure = None;
                for (universe, data) in universes.iter().zip(&current) {
                    // Falha de rede é passageira: o próximo quadro tenta de novo.
                    if let Err(e) = socket.send_to(&artnet::dmx(*universe, sequence, data), target)
                    {
                        failure = Some(e.to_string());
                    }
                }
                *last_error.lock().unwrap() = failure;
                // Zero desliga a sequência no protocolo, então ela vai de 1 a 255.
                sequence = sequence.checked_add(1).unwrap_or(1);
                next = (next + PERIOD).max(Instant::now());
                thread::sleep(next.saturating_duration_since(Instant::now()));
            }
        });
        Ok(Self {
            stop,
            error,
            thread: Some(thread),
        })
    }

    /// Erro do último quadro, ou nada se ele saiu do PC.
    pub fn error(&self) -> Option<String> {
        self.error.lock().unwrap().clone()
    }
}

impl Drop for Sender {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}
