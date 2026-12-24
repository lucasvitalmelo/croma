use nucleo::fake::{Event, FakeLumikit};
use nucleo::mixer::DARK;
use nucleo::sender::Sender;
use std::net::{Ipv4Addr, SocketAddrV4};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

const LOCAL: Ipv4Addr = Ipv4Addr::LOCALHOST;

#[test]
fn envia_os_dois_universos_sem_parar() {
    let fake = FakeLumikit::bind(LOCAL, 0).unwrap();
    let target = fake.address().unwrap();
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        while let Ok(event) = fake.next() {
            if let Event::Dmx { universe, data } = event {
                if tx.send((universe, data)).is_err() {
                    break;
                }
            }
        }
    });
    let mut frames = DARK;
    frames[0][0] = 11;
    frames[1][511] = 22;
    let start = Instant::now();
    let sender = Sender::start(LOCAL, target, [0, 1], move || frames).unwrap();
    let packets: Vec<_> = (0..40)
        .map(|_| rx.recv_timeout(Duration::from_secs(2)).unwrap())
        .collect();
    let elapsed = start.elapsed();
    drop(sender);

    assert!(packets
        .iter()
        .filter(|(u, _)| *u == 0)
        .all(|(_, d)| d[0] == 11));
    assert!(packets
        .iter()
        .filter(|(u, _)| *u == 1)
        .all(|(_, d)| d[511] == 22));
    assert_eq!(packets.iter().filter(|(u, _)| *u == 1).count(), 20);
    // 20 quadros são 19 intervalos de 25 ms. Mais rápido que isso passaria de 44 por segundo.
    assert!(
        elapsed >= Duration::from_millis(19 * 23),
        "rápido demais: {elapsed:?}"
    );
}

#[test]
fn avisa_quando_o_envio_falha() {
    // Preso à rede interna do PC, o Windows recusa qualquer destino de fora.
    // 192.0.2.1 é um endereço reservado para exemplos.
    let outside = SocketAddrV4::new(Ipv4Addr::new(192, 0, 2, 1), 6454);
    let sender = Sender::start(LOCAL, outside, [0, 1], || DARK).unwrap();
    thread::sleep(Duration::from_millis(200));
    assert!(sender.error().is_some());
}
