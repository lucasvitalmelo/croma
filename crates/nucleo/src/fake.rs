use crate::artnet;
use std::io;
use std::net::{Ipv4Addr, SocketAddr, SocketAddrV4, UdpSocket};

/// Lumikit de mentira: responde à procura e devolve os quadros recebidos.
pub struct FakeLumikit {
    socket: UdpSocket,
    ip: Ipv4Addr,
}

pub enum Event {
    Polled(SocketAddr),
    Dmx { universe: u16, data: Vec<u8> },
}

impl FakeLumikit {
    pub fn bind(ip: Ipv4Addr, port: u16) -> io::Result<Self> {
        Ok(Self {
            socket: UdpSocket::bind((ip, port))?,
            ip,
        })
    }

    pub fn address(&self) -> io::Result<SocketAddrV4> {
        Ok(SocketAddrV4::new(self.ip, self.socket.local_addr()?.port()))
    }

    /// Espera o próximo pacote Art-Net válido.
    pub fn next(&self) -> io::Result<Event> {
        let mut buffer = [0u8; 1024];
        loop {
            let (size, from) = self.socket.recv_from(&mut buffer)?;
            let packet = &buffer[..size];
            if artnet::is_poll(packet) {
                self.socket
                    .send_to(&artnet::poll_reply(self.ip, "Lumikit falso", [0, 1]), from)?;
                return Ok(Event::Polled(from));
            }
            if let Some((universe, data)) = artnet::parse_dmx(packet) {
                return Ok(Event::Dmx { universe, data });
            }
        }
    }
}
