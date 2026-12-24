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
