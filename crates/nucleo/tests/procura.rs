use nucleo::fake::{Event, FakeLumikit};
use nucleo::network::ask;
use std::net::{Ipv4Addr, SocketAddrV4};
use std::thread;
use std::time::Duration;

const LOCAL: Ipv4Addr = Ipv4Addr::LOCALHOST;

#[test]
fn procura_encontra_o_aparelho() {
    let fake = FakeLumikit::bind(LOCAL, 0).unwrap();
    let target = fake.address().unwrap();
    let server = thread::spawn(move || matches!(fake.next().unwrap(), Event::Polled(_)));
    let found = ask(
        SocketAddrV4::new(LOCAL, 0),
        &[target],
        Duration::from_millis(500),
    )
    .unwrap();
    assert!(server.join().unwrap());
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].short_name, "Lumikit falso");
    assert_eq!(found[0].universes, [0, 1]);
}
