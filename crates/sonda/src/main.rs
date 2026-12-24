mod args;

use args::Pair;
use nucleo::artnet::PORT;
use nucleo::mixer::{Frames, DARK};
use nucleo::network::{self, Medium, NetworkError};
use nucleo::sender::Sender;
use std::io::{self, BufRead, Write};
use std::net::{Ipv4Addr, SocketAddrV4};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

const HELP: &str = "\
Sonda do Lumikit

  sonda redes
      Mostra as placas de rede deste PC.
  sonda procurar
      Procura o Lumikit em todas as placas.
  sonda acender <ip> <universo> <canal=valor> [canal=valor...] [segundos] [--sem-apagar]
      Liga os canais juntos. Exemplo: sonda acender 192.168.0.30 0 1=255 5=40 10
      Com --sem-apagar, o sinal para de repente no fim.
  sonda varrer <ip> <universo> [canal inicial] [--manter canal=valor,canal=valor]
      Liga um canal por vez, com os de --manter sempre ligados.
      Enter avança, v volta, s sai.

ATENÇÃO: tire a máquina de fumaça da tomada e feche o dot2 antes de acender ou varrer.";

type Failure = Box<dyn std::error::Error>;

fn main() {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let command = if args.is_empty() {
        String::new()
    } else {
        args.remove(0)
    };
    let result = match command.as_str() {
        "redes" => networks(),
        "procurar" => search(),
        "acender" => light(args),
        "varrer" => sweep(args),
        _ => {
            println!("{HELP}");
            Ok(())
        }
    };
    if let Err(error) = result {
        eprintln!("Erro: {error}");
        std::process::exit(1);
    }
}

fn networks() -> Result<(), Failure> {
    for a in network::adapters()? {
        let medium = match a.medium {
            Medium::Cable => "cabo",
            Medium::WiFi => "Wi-Fi",
            Medium::Other => "outra",
        };
        println!("{:<30} {:<6} {:<16} {}", a.name, medium, a.ip, a.mask);
    }
    Ok(())
}

fn search() -> Result<(), Failure> {
    let adapters = network::adapters()?;
    let used: Vec<Ipv4Addr> = adapters.iter().map(|a| a.ip).collect();
    let mut found = false;
    for a in &adapters {
        println!("Procurando por {} ({})...", a.name, a.ip);
        match network::discover(a, Duration::from_secs(3)) {
            Ok(replies) => {
                for r in replies {
                    found = true;
                    println!(
                        "  ACHEI {} em {}, firmware {}, universos {:?}",
                        r.long_name, r.ip, r.firmware, r.universes
                    );
                    if !network::same_network(a.ip, r.ip, a.mask) {
                        if let Some((ip, mask)) = network::propose(r.ip, &used) {
                            println!(
                                "  Está em outra rede. Este PC precisaria de {ip}, máscara {mask}."
                            );
                        }
                    }
                }
            }
            Err(NetworkError::PortInUse) => {
                println!("  A porta {PORT} está ocupada. Feche o dot2 ou outro programa de luz.")
            }
            Err(NetworkError::Io(error)) => println!("  Não deu para usar esta placa: {error}"),
        }
    }
    if !found {
        println!("Ninguém respondeu. Confira energia, cabo e firewall.");
        println!("Se estiver tudo certo, este PC pode estar em outra rede. Compare com o IP usado no dot2.");
    }
    Ok(())
}

/// Usa a placa que está na rede do Lumikit, para o sinal não sair pelo Wi-Fi errado.
fn transmit(
    ip: Ipv4Addr,
    universe: u16,
    first: Frames,
) -> Result<(Sender, Arc<Mutex<Frames>>), Failure> {
    let local = network::local_for(ip, &network::adapters()?).unwrap_or(Ipv4Addr::UNSPECIFIED);
    if local.is_unspecified() && !ip.is_loopback() {
        println!("Aviso: nenhuma placa deste PC está na rede de {ip}. Pode não acender.");
    }
    let frames = Arc::new(Mutex::new(first));
    let shared = frames.clone();
    // O segundo universo vai apagado, no número vizinho.
    let universes = [universe, universe ^ 1];
    let sender = Sender::start(local, SocketAddrV4::new(ip, PORT), universes, move || {
        *shared.lock().unwrap()
    })?;
    thread::sleep(Duration::from_millis(100));
    warn_failure(&sender);
    Ok((sender, frames))
}

fn warn_failure(sender: &Sender) {
    if let Some(error) = sender.error() {
        println!("ATENÇÃO: o sinal não está saindo deste PC: {error}");
    }
}

/// Tira o IP e o universo do começo da lista.
fn target(args: &mut Vec<String>) -> Result<(Ipv4Addr, u16), Failure> {
    if args.len() < 2 {
        return Err("falta informar o IP e o universo".into());
    }
    let ip = args.remove(0).parse().map_err(|_| "o IP não é válido")?;
    let universe: u8 = args
        .remove(0)
        .parse()
        .map_err(|_| "o universo vai de 0 a 255")?;
    Ok((ip, universe.into()))
}

fn frames_with(pairs: &[Pair]) -> Frames {
    let mut frames = DARK;
    for (channel, value) in pairs {
        frames[0][*channel] = *value;
    }
    frames
}

fn light(mut args: Vec<String>) -> Result<(), Failure> {
    let keep = args::take_flag(&mut args, "--sem-apagar");
    let (ip, universe) = target(&mut args)?;
    let seconds = match args.last() {
        Some(last) if !last.contains('=') => {
            let seconds = last
                .parse()
                .map_err(|_| format!("não entendi {last}; use canal=valor ou segundos"))?;
            args.pop();
            seconds
        }
        _ => 5,
    };
    if args.is_empty() {
        return Err("falta informar canal=valor, como 1=255".into());
    }
    let pairs = args::pairs(&args.join(","))?;
    let (sender, frames) = transmit(ip, universe, frames_with(&pairs))?;
    println!("Enviando {} por {seconds} s.", args.join(" "));
    thread::sleep(Duration::from_secs(seconds));
    warn_failure(&sender);
    if keep {
        drop(sender);
        println!("Sinal interrompido sem apagar. As luzes seguraram ou apagaram?");
    } else {
        turn_off(sender, &frames);
    }
    Ok(())
}

fn turn_off(sender: Sender, frames: &Mutex<Frames>) {
    *frames.lock().unwrap() = DARK;
    thread::sleep(Duration::from_millis(500));
    drop(sender);
}

fn sweep(mut args: Vec<String>) -> Result<(), Failure> {
    let held = match args::take_option(&mut args, "--manter")? {
        Some(text) => args::pairs(&text)?,
        None => Vec::new(),
    };
    let (ip, universe) = target(&mut args)?;
    let mut channel = match args.first() {
        Some(text) => args::channel(text)?,
        None => 0,
    };
    let at = |channel: usize| {
        let mut frames = frames_with(&held);
        frames[0][channel] = 255;
        frames
    };
    let (sender, frames) = transmit(ip, universe, at(channel))?;
    let mut lines = io::stdin().lock().lines();
    loop {
        *frames.lock().unwrap() = at(channel);
        print!(
            "Canal {} em 255. Enter avança, v volta, s sai: ",
            channel + 1
        );
        io::stdout().flush()?;
        match lines.next().transpose()?.as_deref().map(str::trim) {
            None | Some("s") => break,
            Some("v") => channel = channel.saturating_sub(1),
            Some(_) if channel == 511 => break,
            Some(_) => channel += 1,
        }
        warn_failure(&sender);
    }
    turn_off(sender, &frames);
    println!("Tudo apagado.");
    Ok(())
}
