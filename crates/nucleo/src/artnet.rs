use std::net::Ipv4Addr;

pub const PORT: u16 = 6454;
const ID: &[u8; 8] = b"Art-Net\0";
const OP_POLL: u16 = 0x2000;
const OP_POLL_REPLY: u16 = 0x2100;
const OP_DMX: u16 = 0x5000;
const VERSION: [u8; 2] = [0, 14];

#[derive(Clone, Debug, PartialEq)]
pub struct PollReply {
    pub ip: Ipv4Addr,
    pub short_name: String,
    pub long_name: String,
    pub firmware: u16,
    /// Universos das portas de saída, na ordem do aparelho.
    pub universes: Vec<u16>,
}

fn header(op: u16) -> Vec<u8> {
    let mut packet = ID.to_vec();
    packet.extend(op.to_le_bytes());
    packet
}

fn opcode(packet: &[u8]) -> Option<u16> {
    let rest = packet.strip_prefix(ID)?;
    Some(u16::from_le_bytes([*rest.first()?, *rest.get(1)?]))
}

pub fn dmx(universe: u16, sequence: u8, data: &[u8; 512]) -> Vec<u8> {
    let [net, sub_uni] = universe.to_be_bytes();
    let mut packet = header(OP_DMX);
    packet.extend(VERSION);
    packet.extend([sequence, 0, sub_uni, net & 0x7f]);
    packet.extend(512u16.to_be_bytes());
    packet.extend(data);
    packet
}

pub fn parse_dmx(packet: &[u8]) -> Option<(u16, Vec<u8>)> {
    if opcode(packet)? != OP_DMX || packet.len() < 18 {
        return None;
    }
    let universe = u16::from_be_bytes([packet[15], packet[14]]);
    let length = u16::from_be_bytes([packet[16], packet[17]]) as usize;
    Some((universe, packet.get(18..18 + length)?.to_vec()))
}

pub fn poll() -> Vec<u8> {
    let mut packet = header(OP_POLL);
    packet.extend(VERSION);
    packet.extend([0, 0]);
    packet
}

pub fn is_poll(packet: &[u8]) -> bool {
    opcode(packet) == Some(OP_POLL)
}

fn text(field: &[u8]) -> String {
    let end = field.iter().position(|&b| b == 0).unwrap_or(field.len());
    String::from_utf8_lossy(&field[..end]).trim().to_string()
}

pub fn parse_poll_reply(packet: &[u8]) -> Option<PollReply> {
    if opcode(packet)? != OP_POLL_REPLY || packet.len() < 194 {
        return None;
    }
    let base = (packet[18] as u16 & 0x7f) << 8 | (packet[19] as u16 & 0x0f) << 4;
    let ports = (packet[173] as usize).min(4);
    let universes = (0..ports)
        .filter(|port| packet[174 + port] & 0x80 != 0)
        .map(|port| base | (packet[190 + port] as u16 & 0x0f))
        .collect();
    Some(PollReply {
        ip: Ipv4Addr::new(packet[10], packet[11], packet[12], packet[13]),
        short_name: text(&packet[26..44]),
        long_name: text(&packet[44..108]),
        firmware: u16::from_be_bytes([packet[16], packet[17]]),
        universes,
    })
}

/// Resposta de um aparelho de 2 saídas, usada pelo Lumikit falso.
pub fn poll_reply(ip: Ipv4Addr, name: &str, universes: [u16; 2]) -> Vec<u8> {
    let mut packet = header(OP_POLL_REPLY);
    packet.resize(239, 0);
    packet[10..14].copy_from_slice(&ip.octets());
    packet[14..16].copy_from_slice(&PORT.to_le_bytes());
    packet[17] = 10;
    packet[18] = (universes[0] >> 8) as u8 & 0x7f;
    packet[19] = (universes[0] >> 4) as u8 & 0x0f;
    let name = &name.as_bytes()[..name.len().min(17)];
    packet[26..26 + name.len()].copy_from_slice(name);
    packet[44..44 + name.len()].copy_from_slice(name);
    packet[173] = 2;
    for (port, universe) in universes.iter().enumerate() {
        packet[174 + port] = 0x80;
        packet[190 + port] = *universe as u8 & 0x0f;
    }
    packet
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn artdmx_tem_os_bytes_do_protocolo() {
        let mut data = [0u8; 512];
        data[0] = 255;
        data[511] = 7;
        let packet = dmx(0x0123, 9, &data);
        assert_eq!(packet.len(), 530);
        assert_eq!(&packet[..8], b"Art-Net\0");
        assert_eq!(
            packet[8..18],
            [0x00, 0x50, 0, 14, 9, 0, 0x23, 0x01, 0x02, 0x00]
        );
        assert_eq!((packet[18], packet[529]), (255, 7));
        assert_eq!(parse_dmx(&packet), Some((0x0123, data.to_vec())));
    }

    #[test]
    fn artpoll_tem_14_bytes() {
        assert_eq!(poll(), b"Art-Net\0\x00\x20\x00\x0e\x00\x00");
        assert!(is_poll(&poll()));
    }

    #[test]
    fn le_a_resposta_do_aparelho() {
        let reply = parse_poll_reply(&poll_reply(Ipv4Addr::new(2, 0, 0, 30), "PRO 2", [16, 17]));
        let reply = reply.unwrap();
        assert_eq!(reply.ip, Ipv4Addr::new(2, 0, 0, 30));
        assert_eq!(reply.short_name, "PRO 2");
        assert_eq!(reply.firmware, 10);
        assert_eq!(reply.universes, [16, 17]);
    }

    #[test]
    fn ignora_pacotes_estranhos() {
        for packet in [
            &b""[..],
            b"Art-Net\0",
            b"Art-Net\0\x00\x21",
            b"outra coisa qualquer",
        ] {
            assert_eq!(parse_poll_reply(packet), None);
            assert_eq!(parse_dmx(packet), None);
            assert!(!is_poll(packet));
        }
        let mut cut = dmx(0, 1, &[0; 512]);
        cut.truncate(100);
        assert_eq!(parse_dmx(&cut), None);
    }
}
