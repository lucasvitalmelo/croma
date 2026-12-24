use crate::config::Device;
use crate::live::DeviceLive;
use crate::patch::{self, PatchError};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

pub const VERSION: u32 = 1;

/// Dispositivo com o lugar dele no palco, em porcentagem.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Placed {
    #[serde(flatten)]
    pub device: Device,
    pub x: f64,
    pub y: f64,
    pub line: Option<String>,
    /// Lugar ao longo da linha, de 0 a 1.
    pub u: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Line {
    pub id: String,
    pub name: String,
    pub x1: f64,
    pub y1: f64,
    pub x2: f64,
    pub y2: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Shortcut {
    pub id: String,
    pub name: String,
    pub devices: Vec<String>,
    /// O atalho "Todos": inclui sozinho todas as luzes.
    pub all: bool,
    /// Nome do desenho, que só a tela conhece. Montagens até a 0.1.0 não têm este campo.
    #[serde(default)]
    pub icon: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Control {
    pub id: String,
    pub name: String,
    pub devices: Vec<String>,
    pub fixed: bool,
    pub master: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Position {
    pub id: String,
    pub name: String,
    /// Pan e tilt de cada dispositivo, porque cada um aponta de um lugar.
    pub values: HashMap<String, [f64; 2]>,
}

/// Foto do palco todo: o estado de cada luz e a posição de cada fader.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Scene {
    pub id: String,
    pub name: String,
    /// Transição, em segundos.
    pub fade: f32,
    pub devices: HashMap<String, DeviceLive>,
    pub controls: HashMap<String, f32>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Connection {
    pub ip: Option<String>,
    pub universes: [u16; 2],
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum View {
    Controls,
    Devices,
}

/// A montagem inteira: é isto que vai para o arquivo de backup.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Show {
    pub version: u32,
    pub devices: Vec<Placed>,
    pub lines: Vec<Line>,
    pub shortcuts: Vec<Shortcut>,
    pub controls: Vec<Control>,
    pub colors: Vec<[u8; 3]>,
    pub positions: Vec<Position>,
    /// Montagens até a 0.1.0 não têm cenas.
    #[serde(default)]
    pub scenes: Vec<Scene>,
    pub connection: Connection,
    pub view: View,
}

impl Default for Show {
    fn default() -> Self {
        Self {
            version: VERSION,
            devices: Vec::new(),
            lines: Vec::new(),
            shortcuts: vec![Shortcut {
                id: "todos".into(),
                name: "Todos".into(),
                devices: Vec::new(),
                all: true,
                icon: Some("all".into()),
            }],
            controls: vec![Control {
                id: "geral".into(),
                name: "Geral".into(),
                devices: Vec::new(),
                fixed: true,
                master: true,
            }],
            colors: vec![
                [255, 255, 255],
                [255, 0, 0],
                [255, 122, 0],
                [255, 230, 0],
                [0, 255, 0],
                [0, 255, 255],
                [0, 0, 255],
                [170, 0, 255],
                [255, 0, 150],
            ],
            positions: Vec::new(),
            scenes: Vec::new(),
            connection: Connection {
                ip: None,
                universes: [0, 1],
            },
            view: View::Controls,
        }
    }
}

impl Show {
    /// Lê um arquivo de montagem, recusando o que não serve com uma explicação.
    pub fn parse(text: &str) -> Result<Self, String> {
        let invalid = "Este arquivo não é uma montagem do Croma.";
        let value: serde_json::Value = serde_json::from_str(text).map_err(|_| invalid)?;
        let version = value["version"].as_u64().ok_or(invalid)?;
        if version > VERSION.into() {
            return Err(
                "Este arquivo foi feito em uma versão mais nova do app. Atualize o app antes."
                    .into(),
            );
        }
        let show: Self = serde_json::from_value(value).map_err(|_| invalid)?;
        show.check()?;
        Ok(show)
    }

    pub fn check(&self) -> Result<(), String> {
        let devices = self.plain_devices();
        let mut ids = HashSet::new();
        for device in &devices {
            if !ids.insert(&device.id) {
                return Err(format!("{} aparece duas vezes.", device.label));
            }
            patch::check(&devices, device).map_err(|error| {
                let reason = match error {
                    PatchError::NoChannels => "não tem canais".into(),
                    PatchError::BadOutput => "está em uma saída que não existe".into(),
                    PatchError::OutOfRange => "passa do canal 512".into(),
                    PatchError::Conflict { label, from, to } => {
                        format!("usa canais de {label} ({from} a {to})")
                    }
                };
                format!("{} {reason}.", device.label)
            })?;
        }
        if self.connection.universes.iter().any(|u| *u > 255) {
            return Err("O universo vai de 0 a 255.".into());
        }
        Ok(())
    }

    pub fn plain_devices(&self) -> Vec<Device> {
        self.devices.iter().map(|d| d.device.clone()).collect()
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::config::{Channel, Kind};

    pub fn sample() -> Show {
        let device = |id: &str, address| Placed {
            device: Device {
                id: id.into(),
                kind: Kind::Beam,
                label: id.to_uppercase(),
                output: 1,
                address,
                channels: vec![
                    Channel::Dimmer,
                    Channel::Strobe {
                        open: 255,
                        from: 10,
                        to: 200,
                    },
                ],
            },
            x: 50.0,
            y: 33.3,
            line: None,
            u: 0.5,
        };
        Show {
            devices: vec![device("a", 1), device("b", 3)],
            positions: vec![Position {
                id: "p".into(),
                name: "Centro".into(),
                values: [("a".to_string(), [0.5, 0.25])].into(),
            }],
            scenes: vec![Scene {
                id: "c".into(),
                name: "Abertura".into(),
                fade: 2.0,
                devices: [(
                    "a".to_string(),
                    DeviceLive {
                        level: 0.7,
                        ..Default::default()
                    },
                )]
                .into(),
                controls: [("geral".to_string(), 0.3)].into(),
            }],
            ..Show::default()
        }
    }

    #[test]
    fn vai_e_volta_do_arquivo_sem_perda() {
        let text = serde_json::to_string_pretty(&sample()).unwrap();
        assert_eq!(Show::parse(&text), Ok(sample()));
    }

    #[test]
    fn abre_montagem_antiga_sem_icones_nem_cenas() {
        let mut value = serde_json::to_value(sample()).unwrap();
        value["shortcuts"][0]
            .as_object_mut()
            .unwrap()
            .remove("icon")
            .unwrap();
        value.as_object_mut().unwrap().remove("scenes").unwrap();
        let show = Show::parse(&value.to_string()).unwrap();
        assert_eq!((&show.shortcuts[0].icon, show.scenes.len()), (&None, 0));
    }

    #[test]
    fn recusa_arquivo_estranho_ou_mais_novo() {
        for text in ["", "{}", "[1]", r#"{"version":1}"#] {
            assert!(Show::parse(text)
                .unwrap_err()
                .contains("não é uma montagem"));
        }
        let newer = Show {
            version: 2,
            ..sample()
        };
        let text = serde_json::to_string(&newer).unwrap();
        assert!(Show::parse(&text).unwrap_err().contains("mais nova"));
    }

    #[test]
    fn recusa_enderecos_em_conflito() {
        let mut show = sample();
        show.devices[1].device.address = 2;
        assert_eq!(show.check(), Err("A usa canais de B (2 a 3).".into()));
    }
}
