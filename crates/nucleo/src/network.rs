use crate::artnet::{self, PollReply};
use std::io;
use std::net::{IpAddr, Ipv4Addr, SocketAddrV4, UdpSocket};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Medium {
    Cable,
    WiFi,
    Other,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Adapter {
    pub name: String,
    pub medium: Medium,
    pub ip: Ipv4Addr,
    pub mask: Ipv4Addr,
}

#[derive(Debug)]
pub enum NetworkError {
    /// Outro programa de luz, como o dot2, está usando a porta do Art-Net.
    PortInUse,
    Io(io::Error),
}

impl From<io::Error> for NetworkError {
    fn from(error: io::Error) -> Self {
        match error.kind() {
            io::ErrorKind::AddrInUse => Self::PortInUse,
            _ => Self::Io(error),
        }
    }
}

/// Placas ativas com IPv4, uma entrada por endereço.
pub fn adapters() -> io::Result<Vec<Adapter>> {
    let details = ipconfig::get_adapters().map_err(io::Error::other)?;
    let found = if_addrs::get_if_addrs()?;
    Ok(found
        .into_iter()
        .filter(|i| !i.is_loopback())
        .filter_map(|i| {
            let if_addrs::IfAddr::V4(v4) = i.addr else {
                return None;
            };
            let detail = details.iter().find(|d| {
                d.oper_status() == ipconfig::OperStatus::IfOperStatusUp
                    && d.ip_addresses().contains(&IpAddr::V4(v4.ip))
            })?;
            let medium = match detail.if_type() {
                ipconfig::IfType::EthernetCsmacd => Medium::Cable,
                ipconfig::IfType::Ieee80211 => Medium::WiFi,
                _ => Medium::Other,
            };
            Some(Adapter {
                name: detail.friendly_name().to_string(),
                medium,
                ip: v4.ip,
                mask: v4.netmask,
            })
        })
        .collect())
}

pub fn same_network(a: Ipv4Addr, b: Ipv4Addr, mask: Ipv4Addr) -> bool {
    u32::from(a) & u32::from(mask) == u32::from(b) & u32::from(mask)
}

pub fn broadcast(ip: Ipv4Addr, mask: Ipv4Addr) -> Ipv4Addr {
    Ipv4Addr::from(u32::from(ip) | !u32::from(mask))
}

/// IP e máscara para o PC alcançar o aparelho, evitando os já usados.
pub fn propose(node: Ipv4Addr, used: &[Ipv4Addr]) -> Option<(Ipv4Addr, Ipv4Addr)> {
    let [a, b, c, _] = node.octets();
    let mask = match a {
        2 | 10 => Ipv4Addr::new(255, 0, 0, 0),
        _ => Ipv4Addr::new(255, 255, 255, 0),
    };
    (10..=250)
        .map(|last| Ipv4Addr::new(a, b, c, last))
        .find(|ip| *ip != node && !used.contains(ip))
        .map(|ip| (ip, mask))
}

/// IP deste PC na rede do aparelho, preferindo o cabo ao Wi-Fi.
pub fn local_for(node: Ipv4Addr, adapters: &[Adapter]) -> Option<Ipv4Addr> {
    adapters
        .iter()
        .filter(|a| same_network(a.ip, node, a.mask))
        .min_by_key(|a| a.medium != Medium::Cable)
        .map(|a| a.ip)
}

/// Pergunta quem está na rede e junta as respostas até o tempo acabar.
pub fn ask(
    local: SocketAddrV4,
    targets: &[SocketAddrV4],
    wait: Duration,
) -> Result<Vec<PollReply>, NetworkError> {
    // O Windows aceita 0.0.0.0 e um IP específico na mesma porta ao mesmo tempo.
    // Testar os dois revela um programa de luz aberto de qualquer uma das formas.
    drop(UdpSocket::bind((Ipv4Addr::UNSPECIFIED, local.port()))?);
    let socket = UdpSocket::bind(local)?;
    socket.set_broadcast(true)?;
    let mut sent = false;
    let mut failure = None;
    for target in targets {
        match socket.send_to(&artnet::poll(), target) {
            Ok(_) => sent = true,
            Err(error) => failure = Some(error),
        }
    }
    if let (false, Some(error)) = (sent, failure) {
        return Err(error.into());
    }
    let end = Instant::now() + wait;
    let mut replies: Vec<PollReply> = Vec::new();
    let mut buffer = [0u8; 1024];
    loop {
        let left = end.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Ok(replies);
        }
        socket.set_read_timeout(Some(left))?;
        // O Windows devolve erro aqui se algum destino recusou o pacote: ignorar e seguir.
        let Ok((size, _)) = socket.recv_from(&mut buffer) else {
            continue;
        };
        if let Some(reply) = artnet::parse_poll_reply(&buffer[..size]) {
            if !replies.contains(&reply) {
                replies.push(reply);
            }
        }
    }
}

/// Procura por uma placa, na rede dela e no broadcast geral.
pub fn discover(adapter: &Adapter, wait: Duration) -> Result<Vec<PollReply>, NetworkError> {
    let targets = [broadcast(adapter.ip, adapter.mask), Ipv4Addr::BROADCAST]
        .map(|ip| SocketAddrV4::new(ip, artnet::PORT));
    ask(SocketAddrV4::new(adapter.ip, artnet::PORT), &targets, wait)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(text: &str) -> Ipv4Addr {
        text.parse().unwrap()
    }

    #[test]
    fn compara_redes() {
        assert!(same_network(
            ip("192.168.0.10"),
            ip("192.168.0.30"),
            ip("255.255.255.0")
        ));
        assert!(!same_network(
            ip("10.0.0.15"),
            ip("192.168.0.30"),
            ip("255.255.255.0")
        ));
        assert_eq!(
            broadcast(ip("2.0.0.5"), ip("255.0.0.0")),
            ip("2.255.255.255")
        );
    }

    #[test]
    fn sai_pelo_cabo_quando_os_dois_servem() {
        let adapter = |medium, address| Adapter {
            name: String::new(),
            medium,
            ip: ip(address),
            mask: ip("255.255.255.0"),
        };
        let all = [
            adapter(Medium::WiFi, "192.168.0.5"),
            adapter(Medium::Cable, "192.168.0.10"),
        ];
        assert_eq!(
            local_for(ip("192.168.0.30"), &all),
            Some(ip("192.168.0.10"))
        );
        assert_eq!(local_for(ip("2.0.0.1"), &all), None);
    }

    #[test]
    fn propoe_ip_na_rede_do_aparelho() {
        let small = ip("255.255.255.0");
        assert_eq!(
            propose(ip("192.168.0.30"), &[]),
            Some((ip("192.168.0.10"), small))
        );
        assert_eq!(
            propose(ip("192.168.0.10"), &[ip("192.168.0.11")]),
            Some((ip("192.168.0.12"), small))
        );
        assert_eq!(
            propose(ip("2.0.0.30"), &[]),
            Some((ip("2.0.0.10"), ip("255.0.0.0")))
        );
    }

    #[test]
    fn porta_ocupada_tem_erro_proprio() {
        for address in ["127.0.0.1:0", "0.0.0.0:0"] {
            let busy = UdpSocket::bind(address).unwrap();
            let port = busy.local_addr().unwrap().port();
            let result = ask(
                SocketAddrV4::new(Ipv4Addr::LOCALHOST, port),
                &[],
                Duration::ZERO,
            );
            assert!(matches!(result, Err(NetworkError::PortInUse)), "{address}");
        }
    }
}
