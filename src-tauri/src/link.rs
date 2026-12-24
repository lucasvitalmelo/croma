use std::net::{Ipv4Addr, SocketAddrV4};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use nucleo::artnet::PORT;
use nucleo::engine::Engine;
use nucleo::network::{self, Medium, NetworkError};
use nucleo::sender::Sender;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::state::AppState;

const ASK_EVERY: Duration = Duration::from_secs(2);
const ASK_WAIT: Duration = Duration::from_secs(1);
const LOST_AFTER: Duration = Duration::from_secs(10);

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum LinkStatus {
    Off,
    /// Enviando para um IP que nunca respondeu.
    Unconfirmed { ip: Ipv4Addr },
    Connected { ip: Ipv4Addr },
    Lost { ip: Ipv4Addr },
    /// O sinal não está nem saindo deste PC.
    Failing { ip: Ipv4Addr, message: String },
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub ip: Ipv4Addr,
    pub name: String,
    pub universes: Vec<u16>,
    pub reachable: bool,
    /// IP e máscara de que este PC precisa, quando está em outra rede.
    pub needs: Option<(Ipv4Addr, Ipv4Addr)>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub found: Vec<Found>,
    pub port_in_use: bool,
    /// Endereços deste PC, com o nome da placa.
    pub addresses: Vec<String>,
}

struct Current {
    ip: Ipv4Addr,
    sender: Sender,
    last_seen: Option<Instant>,
}

#[derive(Default)]
pub struct Link {
    current: Mutex<Option<Current>>,
    /// A procura e a consulta periódica usam a mesma porta, uma de cada vez.
    port: Mutex<()>,
}

fn judge(ip: Ipv4Addr, error: Option<String>, silence: Option<Duration>) -> LinkStatus {
    match (error, silence) {
        (Some(message), _) => LinkStatus::Failing { ip, message },
        (None, None) => LinkStatus::Unconfirmed { ip },
        (None, Some(silence)) if silence > LOST_AFTER => LinkStatus::Lost { ip },
        (None, Some(_)) => LinkStatus::Connected { ip },
    }
}

impl Link {
    pub fn status(&self) -> LinkStatus {
        match self.current.lock().unwrap().as_ref() {
            None => LinkStatus::Off,
            Some(c) => judge(c.ip, c.sender.error(), c.last_seen.map(|at| at.elapsed())),
        }
    }

    pub fn is_on(&self) -> bool {
        self.current.lock().unwrap().is_some()
    }

    pub fn connect(&self, engine: Arc<Engine>, ip: Ipv4Addr, universes: [u16; 2]) -> Result<(), String> {
        if universes[0] == universes[1] {
            return Err("As duas saídas precisam de universos diferentes.".into());
        }
        let adapters = network::adapters().map_err(|error| error.to_string())?;
        let local = network::local_for(ip, &adapters).unwrap_or(Ipv4Addr::UNSPECIFIED);
        let mut current = self.current.lock().unwrap();
        // Encerra o envio anterior antes de começar o novo.
        *current = None;
        let sender = Sender::start(local, SocketAddrV4::new(ip, PORT), universes, move || engine.frames())
            .map_err(|error| error.to_string())?;
        log::info!("[lumikit] enviando de {local} para {ip}, universos {universes:?}");
        *current = Some(Current { ip, sender, last_seen: None });
        Ok(())
    }

    pub fn disconnect(&self) {
        *self.current.lock().unwrap() = None;
    }

    pub fn search(&self) -> Result<SearchResult, String> {
        let _port = self.port.lock().unwrap();
        let adapters = network::adapters().map_err(|error| error.to_string())?;
        let used: Vec<Ipv4Addr> = adapters.iter().map(|a| a.ip).collect();
        let mut result = SearchResult {
            addresses: adapters.iter().map(|a| format!("{}: {}", a.name, a.ip)).collect(),
            ..Default::default()
        };
        for adapter in &adapters {
            match network::discover(adapter, ASK_WAIT) {
                Ok(replies) => {
                    for reply in replies {
                        if result.found.iter().any(|f| f.ip == reply.ip) {
                            continue;
                        }
                        let reachable = network::local_for(reply.ip, &adapters).is_some();
                        result.found.push(Found {
                            ip: reply.ip,
                            name: if reply.long_name.is_empty() { reply.short_name } else { reply.long_name },
                            universes: reply.universes,
                            reachable,
                            needs: if reachable { None } else { network::propose(reply.ip, &used) },
                        });
                    }
                }
                Err(NetworkError::PortInUse) => result.port_in_use = true,
                Err(NetworkError::Io(error)) => {
                    let wifi = if adapter.medium == Medium::WiFi { " (Wi-Fi)" } else { "" };
                    log::warn!("[lumikit] procura por {}{wifi}: {error}", adapter.name);
                }
            }
        }
        log::info!("[lumikit] procura: {result:?}");
        Ok(result)
    }

    fn ask(&self) {
        let Some(ip) = self.current.lock().unwrap().as_ref().map(|c| c.ip) else {
            return;
        };
        let answered = {
            let _port = self.port.lock().unwrap();
            let any = SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, PORT);
            network::ask(any, &[SocketAddrV4::new(ip, PORT)], ASK_WAIT)
                .is_ok_and(|replies| replies.iter().any(|reply| reply.ip == ip))
        };
        if let Some(current) = self.current.lock().unwrap().as_mut()
            && answered
            && current.ip == ip
        {
            current.last_seen = Some(Instant::now());
        }
    }
}

/// Consulta o Lumikit, avisa a tela e impede o PC de suspender enquanto envia.
pub fn watch(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut last = LinkStatus::Off;
        loop {
            let link = &app.state::<AppState>().link;
            link.ask();
            keep_awake(link.is_on());
            let status = link.status();
            if status != last {
                log::info!("[lumikit] {status:?}");
                let _ = app.emit("link-status", &status);
                last = status;
            }
            std::thread::sleep(ASK_EVERY);
        }
    });
}

#[cfg(windows)]
fn keep_awake(on: bool) {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn SetThreadExecutionState(flags: u32) -> u32;
    }
    const CONTINUOUS: u32 = 0x8000_0000;
    const SYSTEM_AND_DISPLAY: u32 = 0x3;
    // Vale para a thread que chama, por isso fica no laço que nunca termina.
    unsafe { SetThreadExecutionState(if on { CONTINUOUS | SYSTEM_AND_DISPLAY } else { CONTINUOUS }) };
}

#[cfg(not(windows))]
fn keep_awake(_on: bool) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explica_o_estado_da_conexao() {
        let ip = Ipv4Addr::new(2, 0, 0, 30);
        let seconds = |s| Some(Duration::from_secs(s));
        assert_eq!(judge(ip, None, None), LinkStatus::Unconfirmed { ip });
        assert_eq!(judge(ip, None, seconds(3)), LinkStatus::Connected { ip });
        assert_eq!(judge(ip, None, seconds(11)), LinkStatus::Lost { ip });
        let message = "sem rede".to_string();
        assert_eq!(
            judge(ip, Some(message.clone()), seconds(1)),
            LinkStatus::Failing { ip, message }
        );
    }
}
