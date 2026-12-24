use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

/// Estado ao vivo de um dispositivo. Frações vão de 0.0 a 1.0.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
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

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct LiveState {
    pub devices: HashMap<String, DeviceLive>,
    /// Posição do fader de cada controle. O nível de cada dispositivo já vem pronto da tela.
    pub controls: HashMap<String, f32>,
    pub master: f32,
    pub blackout: bool,
    /// Ids com Flash ou "Soltar" pressionado.
    #[serde(skip)]
    pub held: HashSet<String>,
    /// Dispositivo com "Identificar" pressionado.
    #[serde(skip)]
    pub identify: Option<String>,
}

impl Default for LiveState {
    fn default() -> Self {
        Self {
            devices: HashMap::new(),
            controls: HashMap::new(),
            master: 1.0,
            blackout: false,
            held: HashSet::new(),
            identify: None,
        }
    }
}
