# Mesa de luz, plano 1 de 4: núcleo e sonda do Lumikit

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ter o núcleo em Rust que transforma dispositivos em DMX e fala Art-Net, mais um programa de linha de comando para testar o Lumikit real na igreja.

**Architecture:** Um workspace Cargo com duas partes. `nucleo` é uma biblioteca sem tela, com funções puras para o cálculo e um laço de envio em thread própria. `sonda` é um executável pequeno que usa essa biblioteca. O app Tauri dos próximos planos usa a mesma `nucleo`.

**Tech Stack:** Rust 1.99 (edition 2021), serde, if-addrs 0.13, ipconfig 0.3, Windows 10 ou 11.

**Documento de origem:** [design](../specs/2026-12-23-mesa-de-luz-design.md)

---

## Regras deste projeto

- **Não commitar durante o plano.** O usuário quer um commit só, no fim, com aprovação explícita. Por isso as tarefas não têm passo de commit.
- O projeto parte da base do repositório `poc-tauri` do usuário: Tauri, atualização automática, bandeja, instância única e releases. Nome, identificador, ícone e chave são próprios deste app. As regras da base estão no `AGENTS.md`.
- A pasta ainda não é um repositório git. Pergunte antes de rodar `git init`.
- Código em inglês; mensagens ao usuário, comentários e nomes de testes em português.
- Todos os comandos rodam na raiz do projeto.

## Os quatro planos

Cada um termina em algo que funciona. Os planos 2 a 4 são escritos quando o anterior terminar, porque dependem do que o teste real mostrar.

| Plano | Entrega | Seções do design |
|---|---|---|
| **1. Núcleo e sonda** | Acender uma luz da igreja pelo terminal | 3 e 4 (dispositivos e estado), 6 (envio e procura), parte da 9 |
| 2. App de operação | App Tauri com palco, mesa e ajustes, usando uma montagem de exemplo | 2, 3, 5 (uso normal), 7 |
| 3. Edição | Montar o palco do zero: dispositivos, linhas, atalhos, controles e desfazer | 4, 5 (edição e primeiro uso) |
| 4. Conexão, backup e instalador | Tela de conexão, ajuste de rede, backup, diagnóstico e instalador | 6, 8, 9, 10 |

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `Cargo.toml`, `.cargo/config.toml` | Workspace; executável sem depender de instalar nada no Windows |
| `crates/nucleo/src/config.rs` | Dispositivo, tipo e canais |
| `crates/nucleo/src/patch.rs` | Endereços: conflito, limite e próximo livre |
| `crates/nucleo/src/live.rs` | Estado ao vivo |
| `crates/nucleo/src/mixer.rs` | Dispositivos + estado → 2 blocos de 512 valores |
| `crates/nucleo/src/artnet.rs` | Montar e ler pacotes |
| `crates/nucleo/src/sender.rs` | Laço de envio |
| `crates/nucleo/src/fake.rs` | Lumikit falso para testes |
| `crates/nucleo/src/network.rs` | Placas de rede e procura |
| `crates/sonda/src/args.rs` | Ler canais e opções da linha de comando |
| `crates/sonda/src/main.rs` | Comandos `redes`, `procurar`, `acender` e `varrer` |
| `crates/sonda/src/bin/lumikit-falso.rs` | Lumikit falso em janela própria |
| `docs/roteiro-igreja.md` | O que anotar e testar no local |

---

### Tarefa 1: Workspace e modelo de dispositivo

**Arquivos:**
- Criar: `Cargo.toml`, `.cargo/config.toml`
- Criar: `crates/nucleo/Cargo.toml`, `crates/nucleo/src/lib.rs`, `crates/nucleo/src/config.rs`

- [x] **Passo 1: Criar o workspace**

Criar `Cargo.toml`:

```toml
[workspace]
resolver = "2"
members = ["crates/*"]
# O app tem o próprio Cargo.lock e a própria pasta target.
exclude = ["src-tauri"]
```

Criar `.cargo/config.toml`:

```toml
[target.x86_64-pc-windows-msvc]
rustflags = ["-C", "target-feature=+crt-static"]
```

Criar `crates/nucleo/Cargo.toml`:

```toml
[package]
name = "nucleo"
version = "0.1.0"
edition = "2021"

[dependencies]
serde = { version = "1", features = ["derive"] }

[dev-dependencies]
serde_json = "1"
```

Criar `crates/nucleo/src/lib.rs`:

```rust
pub mod config;
```

- [x] **Passo 2: Escrever o teste que falha**

Criar `crates/nucleo/src/config.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dispositivo_vai_e_volta_do_json() {
        let device = Device {
            id: "a".into(),
            kind: Kind::Beam,
            label: "B1".into(),
            output: 1,
            address: 10,
            channels: vec![
                Channel::Pan { inverted: true },
                Channel::Strobe {
                    open: 255,
                    from: 10,
                    to: 200,
                },
                Channel::ColorWheel {
                    slots: vec![WheelSlot {
                        name: "Azul".into(),
                        color: [0, 0, 255],
                        value: 40,
                    }],
                },
            ],
        };
        let json = serde_json::to_string(&device).unwrap();
        assert!(json.contains(r#""function":"colorWheel""#));
        assert_eq!(serde_json::from_str::<Device>(&json).unwrap(), device);
    }
}
```

- [x] **Passo 3: Ver o teste falhar**

```powershell
cargo test -p nucleo
```

Esperado: erro de compilação, `Device` não encontrado.

- [x] **Passo 4: Implementar**

Inserir antes do módulo de testes em `crates/nucleo/src/config.rs`:

```rust
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Par,
    Bar,
    Spot,
    Beam,
    Moving,
    Strobe,
    Smoke,
    Other,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WheelSlot {
    pub name: String,
    pub color: [u8; 3],
    pub value: u8,
}

/// O que um canal DMX faz. As capacidades do dispositivo saem daqui.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "function", rename_all = "camelCase")]
pub enum Channel {
    Dimmer,
    Red,
    Green,
    Blue,
    White,
    Amber,
    Warm,
    Cold,
    ColorWheel { slots: Vec<WheelSlot> },
    Pan { inverted: bool },
    PanFine,
    Tilt { inverted: bool },
    TiltFine,
    Strobe { open: u8, from: u8, to: u8 },
    Smoke,
    Fixed { value: u8 },
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Device {
    pub id: String,
    pub kind: Kind,
    pub label: String,
    /// Saída do Lumikit: 1 (XLR 0) ou 2 (XLR 1).
    pub output: u8,
    /// Endereço DMX inicial, de 1 a 512.
    pub address: u16,
    pub channels: Vec<Channel>,
}

impl Device {
    pub fn has_dimmer(&self) -> bool {
        self.channels.contains(&Channel::Dimmer)
    }

    /// Último canal ocupado. Em u32 para não estourar com dados inválidos.
    pub fn last_channel(&self) -> u32 {
        self.address as u32 + self.channels.len() as u32 - 1
    }
}
```

- [x] **Passo 5: Ver o teste passar**

```powershell
cargo test -p nucleo
```

Esperado: `1 passed`.

### Tarefa 2: Conferência de endereços

**Arquivos:**
- Criar: `crates/nucleo/src/patch.rs`
- Alterar: `crates/nucleo/src/lib.rs`

- [x] **Passo 1: Escrever os testes que falham**

Substituir `crates/nucleo/src/lib.rs` por:

```rust
pub mod config;
pub mod patch;
```

Criar `crates/nucleo/src/patch.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Kind;

    fn device(id: &str, output: u8, address: u16, size: usize) -> Device {
        Device {
            id: id.into(),
            kind: Kind::Par,
            label: id.to_uppercase(),
            output,
            address,
            channels: vec![Channel::Dimmer; size],
        }
    }

    #[test]
    fn aceita_vizinhos_e_a_outra_saida() {
        let devices = [device("a", 1, 8, 7)];
        assert_eq!(check(&devices, &device("b", 1, 1, 7)), Ok(()));
        assert_eq!(check(&devices, &device("b", 1, 15, 7)), Ok(()));
        assert_eq!(check(&devices, &device("b", 2, 8, 7)), Ok(()));
    }

    #[test]
    fn aponta_o_dispositivo_em_conflito() {
        let devices = [device("a", 1, 8, 7)];
        assert_eq!(
            check(&devices, &device("b", 1, 14, 1)),
            Err(PatchError::Conflict {
                label: "A".into(),
                from: 8,
                to: 14
            })
        );
    }

    #[test]
    fn editar_nao_conflita_consigo_mesmo() {
        let devices = [device("a", 1, 8, 7)];
        assert_eq!(check(&devices, &device("a", 1, 10, 7)), Ok(()));
    }

    #[test]
    fn respeita_os_limites() {
        assert_eq!(check(&[], &device("a", 1, 512, 1)), Ok(()));
        assert_eq!(
            check(&[], &device("a", 1, 512, 2)),
            Err(PatchError::OutOfRange)
        );
        assert_eq!(
            check(&[], &device("a", 1, 0, 1)),
            Err(PatchError::OutOfRange)
        );
        assert_eq!(
            check(&[], &device("a", 3, 1, 1)),
            Err(PatchError::BadOutput)
        );
        assert_eq!(
            check(&[], &device("a", 1, 1, 0)),
            Err(PatchError::NoChannels)
        );
    }

    #[test]
    fn encontra_o_proximo_endereco_livre() {
        let devices = [device("a", 1, 1, 7), device("b", 1, 10, 7)];
        assert_eq!(next_free(&devices, 1, 2), Some(8));
        assert_eq!(next_free(&devices, 1, 3), Some(17));
        assert_eq!(next_free(&devices, 2, 7), Some(1));
        assert_eq!(next_free(&[device("a", 1, 1, 512)], 1, 1), None);
    }

    #[test]
    fn avisa_quando_a_intensidade_nao_tem_efeito() {
        assert!(!level_has_effect(&[Channel::Fixed { value: 0 }]));
        assert!(level_has_effect(&[Channel::Warm, Channel::Cold]));
    }
}
```

- [x] **Passo 2: Ver os testes falharem**

```powershell
cargo test -p nucleo patch
```

Esperado: erro de compilação por funções e tipos que ainda não existem.

- [x] **Passo 3: Implementar**

Inserir antes do módulo de testes em `crates/nucleo/src/patch.rs`:

```rust
use crate::config::{Channel, Device};

pub const LAST: u32 = 512;

#[derive(Debug, PartialEq)]
pub enum PatchError {
    NoChannels,
    BadOutput,
    OutOfRange,
    Conflict { label: String, from: u16, to: u32 },
}

/// Confere se `candidate` cabe na saída sem usar canais de outro dispositivo.
/// O próprio dispositivo, pelo id, é ignorado, para servir também na edição.
pub fn check(devices: &[Device], candidate: &Device) -> Result<(), PatchError> {
    if candidate.channels.is_empty() {
        return Err(PatchError::NoChannels);
    }
    if !(1..=2).contains(&candidate.output) {
        return Err(PatchError::BadOutput);
    }
    if candidate.address < 1 || candidate.last_channel() > LAST {
        return Err(PatchError::OutOfRange);
    }
    let conflict = devices.iter().find(|d| {
        d.id != candidate.id
            && d.output == candidate.output
            && !d.channels.is_empty()
            && candidate.address as u32 <= d.last_channel()
            && d.address as u32 <= candidate.last_channel()
    });
    match conflict {
        Some(d) => Err(PatchError::Conflict {
            label: d.label.clone(),
            from: d.address,
            to: d.last_channel(),
        }),
        None => Ok(()),
    }
}

/// Primeiro endereço com `size` canais livres em sequência.
pub fn next_free(devices: &[Device], output: u8, size: usize) -> Option<u16> {
    if size == 0 || size > LAST as usize {
        return None;
    }
    let mut used = [false; LAST as usize + 1];
    for d in devices
        .iter()
        .filter(|d| d.output == output && !d.channels.is_empty())
    {
        for channel in d.address as u32..=d.last_channel().min(LAST) {
            used[channel as usize] = true;
        }
    }
    (1..=LAST as usize + 1 - size)
        .find(|&start| !used[start..start + size].contains(&true))
        .map(|start| start as u16)
}

/// Verdadeiro se mudar a intensidade altera algum canal.
pub fn level_has_effect(channels: &[Channel]) -> bool {
    channels.iter().any(|c| {
        matches!(
            c,
            Channel::Dimmer
                | Channel::Red
                | Channel::Green
                | Channel::Blue
                | Channel::White
                | Channel::Warm
                | Channel::Cold
                | Channel::Smoke
        )
    })
}
```

- [x] **Passo 4: Ver os testes passarem**

```powershell
cargo test -p nucleo patch
```

Esperado: `6 passed`.

### Tarefa 3: Estado ao vivo e cálculo do DMX

**Arquivos:**
- Criar: `crates/nucleo/src/live.rs`, `crates/nucleo/src/mixer.rs`
- Alterar: `crates/nucleo/src/lib.rs`

- [x] **Passo 1: Escrever os testes que falham**

Criar `crates/nucleo/src/live.rs`:

```rust
use std::collections::{HashMap, HashSet};

/// Estado ao vivo de um dispositivo. Frações vão de 0.0 a 1.0.
#[derive(Clone, Debug, PartialEq)]
pub struct DeviceLive {
    pub level: f32,
    pub color: [u8; 3],
    /// 0.0 é quente, 1.0 é frio.
    pub temperature: f32,
    pub wheel: usize,
    pub pan: f32,
    pub tilt: f32,
    /// 0.0 é desligado.
    pub strobe: f32,
}

impl Default for DeviceLive {
    fn default() -> Self {
        Self {
            level: 0.0,
            color: [255, 255, 255],
            temperature: 0.5,
            wheel: 0,
            pan: 0.5,
            tilt: 0.5,
            strobe: 0.0,
        }
    }
}

#[derive(Clone, Debug)]
pub struct LiveState {
    pub devices: HashMap<String, DeviceLive>,
    pub master: f32,
    pub blackout: bool,
    /// Ids com Flash ou "Soltar" pressionado.
    pub held: HashSet<String>,
    /// Dispositivo com "Identificar" pressionado.
    pub identify: Option<String>,
}

impl Default for LiveState {
    fn default() -> Self {
        Self {
            devices: HashMap::new(),
            master: 1.0,
            blackout: false,
            held: HashSet::new(),
            identify: None,
        }
    }
}
```

Substituir `crates/nucleo/src/lib.rs` por:

```rust
pub mod config;
pub mod live;
pub mod mixer;
pub mod patch;
```

Criar `crates/nucleo/src/mixer.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{Kind, WheelSlot};

    fn device(id: &str, address: u16, channels: Vec<Channel>) -> Device {
        Device {
            id: id.into(),
            kind: Kind::Other,
            label: id.into(),
            output: 1,
            address,
            channels,
        }
    }

    fn live(id: &str, state: DeviceLive) -> LiveState {
        LiveState {
            devices: [(id.to_string(), state)].into(),
            ..Default::default()
        }
    }

    fn out(d: &Device, l: &LiveState) -> Vec<u8> {
        let start = d.address as usize - 1;
        mix(std::slice::from_ref(d), l)[0][start..start + d.channels.len()].to_vec()
    }

    fn rgb() -> Vec<Channel> {
        vec![Channel::Red, Channel::Green, Channel::Blue]
    }

    #[test]
    fn com_dimmer_a_cor_vai_cheia() {
        let mut channels = vec![Channel::Dimmer];
        channels.extend(rgb());
        let d = device("a", 5, channels);
        let l = live(
            "a",
            DeviceLive {
                level: 0.5,
                color: [255, 128, 0],
                ..Default::default()
            },
        );
        assert_eq!(out(&d, &l), [128, 255, 128, 0]);
    }

    #[test]
    fn sem_dimmer_o_nivel_multiplica_a_cor() {
        let d = device("a", 1, rgb());
        let l = live(
            "a",
            DeviceLive {
                level: 0.5,
                color: [255, 128, 0],
                ..Default::default()
            },
        );
        assert_eq!(out(&d, &l), [128, 64, 0]);
    }

    #[test]
    fn branco_usa_o_menor_componente_e_ambar_fica_em_zero() {
        let d = device(
            "a",
            1,
            vec![Channel::Dimmer, Channel::White, Channel::Amber],
        );
        let l = live(
            "a",
            DeviceLive {
                level: 1.0,
                color: [255, 100, 60],
                ..Default::default()
            },
        );
        assert_eq!(out(&d, &l), [255, 60, 0]);
    }

    #[test]
    fn temperatura_mistura_quente_e_frio() {
        let d = device("a", 1, vec![Channel::Warm, Channel::Cold]);
        let at = |temperature| {
            out(
                &d,
                &live(
                    "a",
                    DeviceLive {
                        level: 1.0,
                        temperature,
                        ..Default::default()
                    },
                ),
            )
        };
        assert_eq!(at(0.0), [255, 0]);
        assert_eq!(at(0.5), [255, 255]);
        assert_eq!(at(1.0), [0, 255]);
    }

    #[test]
    fn geral_flash_e_apagar_tudo() {
        let d = device("a", 1, vec![Channel::Dimmer]);
        let mut l = live(
            "a",
            DeviceLive {
                level: 0.4,
                ..Default::default()
            },
        );
        l.master = 0.5;
        assert_eq!(out(&d, &l), [51]);
        l.held.insert("a".into());
        assert_eq!(out(&d, &l), [128]);
        l.blackout = true;
        assert_eq!(out(&d, &l), [0]);
    }

    #[test]
    fn identificar_acende_so_um() {
        let a = device("a", 1, vec![Channel::Dimmer]);
        let b = device("b", 2, vec![Channel::Dimmer]);
        let mut l = live(
            "b",
            DeviceLive {
                level: 1.0,
                ..Default::default()
            },
        );
        l.identify = Some("a".into());
        assert_eq!(mix(&[a, b], &l)[0][..2], [255, 0]);
    }

    #[test]
    fn fumaca_so_sai_pressionada_e_ignora_o_geral() {
        let d = device("f", 1, vec![Channel::Smoke]);
        let mut l = live(
            "f",
            DeviceLive {
                level: 0.4,
                ..Default::default()
            },
        );
        l.master = 0.0;
        assert_eq!(out(&d, &l), [0]);
        l.held.insert("f".into());
        assert_eq!(out(&d, &l), [102]);
        l.blackout = true;
        assert_eq!(out(&d, &l), [0]);
    }

    #[test]
    fn movimento_em_16_bits_com_inversao() {
        let d = device(
            "a",
            1,
            vec![
                Channel::Pan { inverted: false },
                Channel::PanFine,
                Channel::Tilt { inverted: true },
                Channel::TiltFine,
            ],
        );
        let l = live(
            "a",
            DeviceLive {
                pan: 0.25,
                tilt: 0.0,
                ..Default::default()
            },
        );
        assert_eq!(out(&d, &l), [64, 0, 255, 255]);
    }

    #[test]
    fn strobo_disco_e_valor_fixo() {
        let slots = vec![
            WheelSlot {
                name: "Branco".into(),
                color: [255; 3],
                value: 0,
            },
            WheelSlot {
                name: "Azul".into(),
                color: [0, 0, 255],
                value: 40,
            },
        ];
        let d = device(
            "a",
            1,
            vec![
                Channel::Strobe {
                    open: 255,
                    from: 10,
                    to: 110,
                },
                Channel::ColorWheel { slots },
                Channel::Fixed { value: 7 },
            ],
        );
        let state = DeviceLive {
            wheel: 1,
            ..Default::default()
        };
        assert_eq!(out(&d, &live("a", state.clone())), [255, 40, 7]);
        assert_eq!(
            out(
                &d,
                &live(
                    "a",
                    DeviceLive {
                        strobe: 0.5,
                        ..state
                    }
                )
            ),
            [60, 40, 7]
        );
    }

    #[test]
    fn endereco_invalido_nao_derruba_o_envio() {
        let mut d = device("a", 512, vec![Channel::Fixed { value: 9 }; 3]);
        assert_eq!(
            mix(std::slice::from_ref(&d), &LiveState::default())[0][511],
            9
        );
        d.output = 0;
        assert_eq!(mix(&[d], &LiveState::default()), DARK);
    }

    #[test]
    fn segunda_saida_e_separada() {
        let mut d = device("a", 1, vec![Channel::Fixed { value: 9 }]);
        d.output = 2;
        let frames = mix(&[d], &LiveState::default());
        assert_eq!((frames[0][0], frames[1][0]), (0, 9));
    }
}
```

- [x] **Passo 2: Ver os testes falharem**

```powershell
cargo test -p nucleo mixer
```

Esperado: erro de compilação por funções e tipos que ainda não existem.

- [x] **Passo 3: Implementar**

Inserir antes do módulo de testes em `crates/nucleo/src/mixer.rs`:

```rust
use crate::config::{Channel, Device};
use crate::live::{DeviceLive, LiveState};

/// Valores das duas saídas do Lumikit.
pub type Frames = [[u8; 512]; 2];

pub const DARK: Frames = [[0; 512]; 2];

/// Nível final das luzes. A fumaça não passa por aqui.
pub fn light_level(id: &str, live: &LiveState) -> f32 {
    if live.blackout {
        return 0.0;
    }
    if let Some(identified) = &live.identify {
        return if identified == id { 1.0 } else { 0.0 };
    }
    let level = if live.held.contains(id) {
        1.0
    } else {
        live.devices.get(id).map_or(0.0, |d| d.level)
    };
    (level * live.master).clamp(0.0, 1.0)
}

fn smoke_level(id: &str, live: &LiveState) -> f32 {
    if live.blackout || !live.held.contains(id) {
        return 0.0;
    }
    live.devices.get(id).map_or(0.0, |d| d.level)
}

fn byte(fraction: f32) -> u8 {
    (fraction.clamp(0.0, 1.0) * 255.0).round() as u8
}

fn position(fraction: f32, inverted: bool) -> [u8; 2] {
    let fraction = fraction.clamp(0.0, 1.0);
    let fraction = if inverted { 1.0 - fraction } else { fraction };
    ((fraction * 65535.0).round() as u16).to_be_bytes()
}

fn value(channel: &Channel, device: &Device, state: &DeviceLive, live: &LiveState) -> u8 {
    let level = light_level(&device.id, live);
    let scale = if device.has_dimmer() { 1.0 } else { level };
    let color = |v: u8| byte(v as f32 / 255.0 * scale);
    let [r, g, b] = state.color;
    let pan_inverted = device.channels.contains(&Channel::Pan { inverted: true });
    let tilt_inverted = device.channels.contains(&Channel::Tilt { inverted: true });
    match channel {
        Channel::Dimmer => byte(level),
        Channel::Red => color(r),
        Channel::Green => color(g),
        Channel::Blue => color(b),
        Channel::White => color(r.min(g).min(b)),
        Channel::Amber => 0,
        Channel::Warm => byte((2.0 * (1.0 - state.temperature)).clamp(0.0, 1.0) * scale),
        Channel::Cold => byte((2.0 * state.temperature).clamp(0.0, 1.0) * scale),
        Channel::ColorWheel { slots } => slots.get(state.wheel).map_or(0, |s| s.value),
        Channel::Pan { inverted } => position(state.pan, *inverted)[0],
        Channel::PanFine => position(state.pan, pan_inverted)[1],
        Channel::Tilt { inverted } => position(state.tilt, *inverted)[0],
        Channel::TiltFine => position(state.tilt, tilt_inverted)[1],
        Channel::Strobe { open, from, to } => {
            if state.strobe <= 0.0 {
                *open
            } else {
                let (from, to) = (*from as f32, *to as f32);
                (from + (to - from) * state.strobe.min(1.0)).round() as u8
            }
        }
        Channel::Smoke => byte(smoke_level(&device.id, live)),
        Channel::Fixed { value } => *value,
    }
}

pub fn mix(devices: &[Device], live: &LiveState) -> Frames {
    let mut frames = DARK;
    let initial = DeviceLive::default();
    for device in devices {
        let state = live.devices.get(&device.id).unwrap_or(&initial);
        let Some(frame) = (device.output as usize)
            .checked_sub(1)
            .and_then(|i| frames.get_mut(i))
        else {
            continue;
        };
        for (offset, channel) in device.channels.iter().enumerate() {
            let slot = (device.address as usize + offset).checked_sub(1);
            if let Some(cell) = slot.and_then(|i| frame.get_mut(i)) {
                *cell = value(channel, device, state, live);
            }
        }
    }
    frames
}
```

- [x] **Passo 4: Ver os testes passarem**

```powershell
cargo test -p nucleo mixer
```

Esperado: `11 passed`.

### Tarefa 4: Pacotes Art-Net

**Arquivos:**
- Criar: `crates/nucleo/src/artnet.rs`
- Alterar: `crates/nucleo/src/lib.rs`

- [x] **Passo 1: Escrever os testes que falham**

Substituir `crates/nucleo/src/lib.rs` por:

```rust
pub mod artnet;
pub mod config;
pub mod live;
pub mod mixer;
pub mod patch;
```

Criar `crates/nucleo/src/artnet.rs`:

```rust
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
```

- [x] **Passo 2: Ver os testes falharem**

```powershell
cargo test -p nucleo artnet
```

Esperado: erro de compilação por funções e tipos que ainda não existem.

- [x] **Passo 3: Implementar**

Inserir antes do módulo de testes em `crates/nucleo/src/artnet.rs`:

```rust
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
```

- [x] **Passo 4: Ver os testes passarem**

```powershell
cargo test -p nucleo artnet
```

Esperado: `4 passed`.

### Tarefa 5: Lumikit falso e laço de envio

**Arquivos:**
- Criar: `crates/nucleo/src/fake.rs`, `crates/nucleo/src/sender.rs`
- Alterar: `crates/nucleo/src/lib.rs`
- Teste: `crates/nucleo/tests/envio.rs`

- [x] **Passo 1: Escrever o Lumikit falso e o teste que falha**

Substituir `crates/nucleo/src/lib.rs` por:

```rust
pub mod artnet;
pub mod config;
pub mod fake;
pub mod live;
pub mod mixer;
pub mod patch;
```

Criar `crates/nucleo/src/fake.rs`:

```rust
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
```

Criar `crates/nucleo/tests/envio.rs`:

```rust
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
```

- [x] **Passo 2: Ver o teste falhar**

```powershell
cargo test -p nucleo --test envio
```

Esperado: erro de compilação, `nucleo::sender` não existe.

- [x] **Passo 3: Implementar**

Substituir `crates/nucleo/src/lib.rs` por:

```rust
pub mod artnet;
pub mod config;
pub mod fake;
pub mod live;
pub mod mixer;
pub mod patch;
pub mod sender;
```

Criar `crates/nucleo/src/sender.rs`:

```rust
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
```

- [x] **Passo 4: Ver o teste passar**

```powershell
cargo test -p nucleo --test envio
```

Esperado: `2 passed`, em cerca de meio segundo.

### Tarefa 6: Placas de rede e procura

**Arquivos:**
- Criar: `crates/nucleo/src/network.rs`
- Alterar: `crates/nucleo/Cargo.toml`, `crates/nucleo/src/lib.rs`
- Teste: `crates/nucleo/tests/procura.rs`

- [x] **Passo 1: Escrever os testes que falham**

Substituir `crates/nucleo/Cargo.toml`:

```toml
[package]
name = "nucleo"
version = "0.1.0"
edition = "2021"

[dependencies]
serde = { version = "1", features = ["derive"] }
if-addrs = "0.13"
ipconfig = "0.3"

[dev-dependencies]
serde_json = "1"
```

Substituir `crates/nucleo/src/lib.rs` por:

```rust
pub mod artnet;
pub mod config;
pub mod fake;
pub mod live;
pub mod mixer;
pub mod network;
pub mod patch;
pub mod sender;
```

Criar `crates/nucleo/src/network.rs`:

```rust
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
```

Criar `crates/nucleo/tests/procura.rs`:

```rust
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
```

- [x] **Passo 2: Ver os testes falharem**

```powershell
cargo test -p nucleo
```

Esperado: erro de compilação, `ask` não existe.

- [x] **Passo 3: Implementar**

Inserir antes do módulo de testes em `crates/nucleo/src/network.rs`:

```rust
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
```

- [x] **Passo 4: Ver tudo passar**

```powershell
cargo test -p nucleo
```

Esperado: `25 passed` nos testes internos, `2 passed` em `envio` e `1 passed` em `procura`.

**Observação para o plano 4:** placas virtuais, como VPN e Hyper-V, aparecem como `Medium::Cable`. Aqui isso só faz a procura tentar uma placa a mais. A tela que muda o IP do PC precisa excluir as virtuais e sempre mostrar o nome da placa antes de alterar.

### Tarefa 7: Sonda

**Arquivos:**
- Criar: `crates/sonda/Cargo.toml`, `crates/sonda/src/args.rs`, `crates/sonda/src/main.rs`, `crates/sonda/src/bin/lumikit-falso.rs`

- [x] **Passo 1: Criar o pacote e os testes que falham**

Criar `crates/sonda/Cargo.toml`:

```toml
[package]
name = "sonda"
version = "0.1.0"
edition = "2021"
default-run = "sonda"

[dependencies]
nucleo = { path = "../nucleo" }
```

Criar `crates/sonda/src/main.rs`:

```rust
mod args;

fn main() {}
```

Criar `crates/sonda/src/args.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_varios_canais() {
        assert_eq!(pairs("1=255,512=0"), Ok(vec![(0, 255), (511, 0)]));
    }

    #[test]
    fn recusa_canal_e_valor_invalidos() {
        for text in ["0=1", "513=1", "1=256", "1", "a=1", ""] {
            assert!(pairs(text).is_err(), "{text}");
        }
    }

    #[test]
    fn tira_as_opcoes_da_lista() {
        let mut args: Vec<String> = ["ip", "--manter", "1=255", "--sem-apagar", "10"]
            .map(String::from)
            .to_vec();
        assert_eq!(take_option(&mut args, "--manter"), Ok(Some("1=255".into())));
        assert!(take_flag(&mut args, "--sem-apagar"));
        assert!(!take_flag(&mut args, "--sem-apagar"));
        assert_eq!(args, ["ip", "10"]);
        assert!(take_option(&mut vec!["--manter".into()], "--manter").is_err());
    }
}
```

- [x] **Passo 2: Ver os testes falharem**

```powershell
cargo test -p sonda
```

Esperado: erro de compilação, `pairs` não existe.

- [x] **Passo 3: Implementar a leitura dos argumentos**

Inserir antes do módulo de testes em `crates/sonda/src/args.rs`:

```rust
/// Canal, de 0 a 511, e valor.
pub type Pair = (usize, u8);

pub fn channel(text: &str) -> Result<usize, String> {
    match text.trim().parse() {
        Ok(number @ 1..=512) => Ok(number - 1),
        _ => Err(format!("o canal vai de 1 a 512, e não {text}")),
    }
}

/// Lê `1=255,5=40`.
pub fn pairs(text: &str) -> Result<Vec<Pair>, String> {
    text.split(',')
        .map(|item| {
            let (number, value) = item
                .split_once('=')
                .ok_or_else(|| format!("use canal=valor, como 1=255, e não {item}"))?;
            let value = value
                .trim()
                .parse()
                .map_err(|_| format!("o valor vai de 0 a 255, e não {value}"))?;
            Ok((channel(number)?, value))
        })
        .collect()
}

/// Tira `--nome valor` da lista e devolve o valor.
pub fn take_option(args: &mut Vec<String>, name: &str) -> Result<Option<String>, String> {
    let Some(index) = args.iter().position(|a| a == name) else {
        return Ok(None);
    };
    if index + 1 >= args.len() {
        return Err(format!("falta o valor de {name}"));
    }
    args.remove(index);
    Ok(Some(args.remove(index)))
}

/// Tira `--nome` da lista e diz se ele estava lá.
pub fn take_flag(args: &mut Vec<String>, name: &str) -> bool {
    let before = args.len();
    args.retain(|a| a != name);
    args.len() != before
}
```

- [x] **Passo 4: Ver os testes passarem**

```powershell
cargo test -p sonda
```

Esperado: `3 passed`. Avisos de função sem uso somem no passo 6.

- [x] **Passo 5: Criar o Lumikit falso executável**

Criar `crates/sonda/src/bin/lumikit-falso.rs`:

```rust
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
```

- [x] **Passo 6: Criar a sonda**

Substituir `crates/sonda/src/main.rs`:

```rust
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
    let local = network::adapters()?
        .into_iter()
        .filter(|a| network::same_network(a.ip, ip, a.mask))
        .min_by_key(|a| a.medium != Medium::Cable)
        .map_or(Ipv4Addr::UNSPECIFIED, |a| a.ip);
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
```

- [x] **Passo 7: Conferir formato e lint e gerar a versão final**

```powershell
cargo fmt --check
```

Esperado: nenhuma saída.

```powershell
cargo clippy --all-targets -- -D warnings
```

Esperado: nenhum aviso.

```powershell
cargo build --release
```

Esperado: `Finished`. Os dois executáveis ficam em `target\release`.

- [x] **Passo 8: Testar de ponta a ponta neste PC**

Em um terminal:

```powershell
.\target\release\lumikit-falso.exe
```

Esperado: `Lumikit falso em 127.0.0.2. Ctrl+C encerra.`

Em outro:

```powershell
.\target\release\sonda.exe acender 127.0.0.2 0 1=255 5=200 2
```

Esperado: o primeiro terminal mostra `universo 0: [1=255 5=200]` e, depois de 2 segundos, `universo 0: []`.

```powershell
.\target\release\sonda.exe acender 127.0.0.2 1 7=90 1 --sem-apagar
```

Esperado: aparece `universo 1: [7=90]`, sem a linha vazia depois.

```powershell
.\target\release\sonda.exe varrer 127.0.0.2 0 10 --manter 1=255
```

Esperado: aparece `[1=255 10=255]`. Enter passa ao canal 11 sem apagar o 1, `v` volta ao 10 e `s` apaga tudo e sai.

```powershell
.\target\release\sonda.exe acender 127.0.0.2 0 600=1
```

Esperado: `Erro: o canal vai de 1 a 512, e não 600`.

### Tarefa 8: Roteiro da igreja e teste do IP adicional

**Arquivos:**
- Criar: `docs/roteiro-igreja.md`, `docs/teste-ip-adicional.md`

- [x] **Passo 1: Criar o roteiro**

Criar `docs/roteiro-igreja.md`:

```markdown
# Roteiro da igreja

Leve num pendrive: `sonda.exe` e este arquivo. A sonda não precisa ser instalada.
Para usar, abra a pasta do pendrive, clique com o botão direito em um espaço vazio e escolha "Abrir no Terminal".

## 1. Copiar o que o dot2 já sabe

É a fonte mais completa. Faça antes de mexer em qualquer coisa.

- [ ] Salve uma cópia do show do dot2 no pendrive
- [ ] Foto da lista de aparelhos (patch): tipo, modo, endereço e universo de cada um
- [ ] Foto das configurações de rede e de Art-Net
- [ ] Com as luzes acesas normalmente, foto dos valores DMX de um par, um canhão e um beam, se o dot2 mostrar
- [ ] Repita a foto do beam em cada cor do disco

## 2. Anotar o resto

- [ ] Foto da etiqueta do Lumikit, com o modelo
- [ ] Rede do PC: rode `.\sonda.exe redes` e fotografe
- [ ] Abra o IP do Lumikit no navegador e fotografe firmware, modo e universos. Não salve nada
- [ ] Foto da marca, do modelo, do endereço e do modo de um aparelho de cada tipo, para conferir com o dot2
- [ ] Em qual saída do Lumikit cada aparelho está ligado

## 3. Preparar

- [ ] Tire a máquina de fumaça da tomada
- [ ] Avise quem estiver no palco: beams podem se mexer e luzes podem piscar
- [ ] Feche o dot2

## 4. Procurar o Lumikit

- [ ] `.\sonda.exe procurar`. Se o Windows perguntar sobre o firewall, permita
- [ ] **Achou:** anote o IP e os universos
- [ ] **Não achou, mas a página dele abre no navegador:** siga usando esse IP
- [ ] **Não achou e a página não abre:** veja nas fotos do dot2 qual rede ele usa. O PC precisa de um IP que comece igual ao do Lumikit
- [ ] **Ninguém sabe o IP:** use o endereço geral da rede do cabo no lugar do IP. Se o PC for 2.0.0.5 com máscara 255.0.0.0, é 2.255.255.255. Se for 192.168.0.10 com máscara 255.255.255.0, é 192.168.0.255

## 5. Mapear um par

Troque `IP` pelo endereço do Lumikit. O universo costuma ser 0 na saída XLR 0 e 1 na XLR 1. No exemplo, o par começa no canal 1 e usa 7 canais.

- [ ] `.\sonda.exe acender IP 0 1=255 2=255 3=255 4=255`. O LED Art-Net do Lumikit parou de piscar? O par acendeu?
- [ ] `.\sonda.exe varrer IP 0 1`. Se cada canal já acende uma cor, o par não tem canal de intensidade
- [ ] Se nada acender, um canal precisa ficar ligado junto. Tente o primeiro: `.\sonda.exe varrer IP 0 1 --manter 1=255`
- [ ] Ainda nada? Troque o canal mantido por 2, 3 e assim por diante, até as cores aparecerem
- [ ] Anote o que cada canal faz e repita com um canhão

## 6. Mapear um beam

No exemplo, o beam começa no canal 101.

- [ ] Pelo manual ou pelas fotos do dot2, ache o canal de intensidade e o de strobo (shutter). Digamos que sejam 106 e 107
- [ ] `.\sonda.exe acender IP 0 106=255 107=255 10`. Acendeu sem piscar? Se não, teste 107 em 0, 10, 50, 100, 150 e 200. Anote o valor de luz aberta
- [ ] Com esses dois ligados, veja os outros: `.\sonda.exe varrer IP 0 101 --manter 106=255,107=255`
- [ ] No canal do disco, digamos 108, teste de 10 em 10: `.\sonda.exe acender IP 0 106=255 107=255 108=10 3`. Anote o valor de cada cor

A seta para cima repete o último comando, e aí basta trocar o número.

## 7. Últimos testes

- [ ] Com um par aceso, termine com `--sem-apagar`: `.\sonda.exe acender IP 0 1=255 2=255 5 --sem-apagar`. A luz segura ou apaga?
- [ ] Ligue a fumaça, espere aquecer e teste 80, 160 e 255 por 1 segundo: `.\sonda.exe acender IP 0 CANAL=80 1`. A quantidade muda?
- [ ] Abra o dot2 e confirme que ele ainda controla as luzes
```

- [x] **Passo 2: Criar o teste do IP adicional**

O design prefere acrescentar um IP à placa do cabo sem perder o atual. Não achamos documentação que garanta isso em placa com DHCP, então é preciso medir. Este teste muda a rede do PC: **quem roda é o usuário**, com um cabo ligado ao roteador.

Criar `docs/teste-ip-adicional.md`:

```markdown
# Teste: acrescentar um IP a uma placa com DHCP

Abra o PowerShell como administrador e troque `Ethernet` pelo nome mostrado em `sonda redes`.
Escolha a placa do cabo de verdade, não VPN nem Hyper-V. Se a sua rede já for 192.168.0.x, use 192.168.77.10 no lugar.

1. Estado inicial. Copie o resultado:

       netsh interface ipv4 show addresses "Ethernet"

2. Permitir IP fixo junto com o DHCP:

       netsh interface ipv4 set interface "Ethernet" dhcpstaticipcoexistence=enabled

3. Acrescentar o IP:

       netsh interface ipv4 add address "Ethernet" 192.168.0.10 255.255.255.0

4. Conferir de novo com o comando do item 1:
   - [ ] O IP original continua lá
   - [ ] O IP novo apareceu
   - [ ] A internet funciona
5. Tire o cabo, espere 10 segundos, ligue de novo e repita o item 4.
6. Reinicie o PC e repita o item 4.
7. Desfazer:

       netsh interface ipv4 delete address "Ethernet" 192.168.0.10
       netsh interface ipv4 set interface "Ethernet" dhcpstaticipcoexistence=disabled

8. Confira se voltou ao resultado do item 1. Se não voltou:

       netsh interface ipv4 set address "Ethernet" dhcp

## Resultado

Versão do Windows, data e o que aconteceu em cada item:
```

- [x] **Passo 3: Entregar ao usuário**

Mostrar os dois arquivos e pedir que rode o teste do IP. Se todos os itens passarem, o plano 4 usa o IP adicional. Se algum falhar, usa a alternativa do design: trocar o IP e guardar a configuração anterior.

## Conclusão do plano

- [x] Rodar as conferências finais:

```powershell
cargo test
```

```powershell
cargo clippy --all-targets -- -D warnings
```

```powershell
cargo fmt --check
```

- [ ] Avisar o usuário que está pronto e perguntar se pode criar o repositório e fazer o commit único.
- [ ] Depois da visita à igreja, atualizar a seção 11 do design com as respostas e só então escrever o plano 2 em definitivo.
