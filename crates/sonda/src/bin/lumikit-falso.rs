use nucleo::artnet::PORT;
use nucleo::fake::{Event, FakeLumikit};
use std::collections::HashMap;
use std::net::Ipv4Addr;

/// Uso: lumikit-falso [ip]. Sem ip, usa 127.0.0.2, que só este PC enxerga.
fn main() -> std::io::Result<()> {
    let ip = std::env::args()
        .nth(1)
        .and_then(|text| text.parse().ok())
        .unwrap_or(Ipv4Addr::new(127, 0, 0, 2));
    let fake = FakeLumikit::bind(ip, PORT)?;
    println!("Lumikit falso em {ip}. Ctrl+C encerra.");
    let mut last: HashMap<u16, Vec<u8>> = HashMap::new();
    loop {
        match fake.next()? {
            Event::Polled(from) => println!("procura recebida de {from}"),
            Event::Dmx { universe, data } => {
                if last.get(&universe) != Some(&data) {
                    let on: Vec<String> = data
                        .iter()
                        .enumerate()
                        .filter(|(_, value)| **value > 0)
                        .map(|(i, value)| format!("{}={value}", i + 1))
                        .collect();
                    println!("universo {universe}: [{}]", on.join(" "));
                    last.insert(universe, data);
                }
            }
        }
    }
}
