use crate::config::{Channel, Device};
use crate::live::{DeviceLive, LiveState};

/// Valores das duas saídas do Lumikit.
pub type Frames = [[u8; 512]; 2];

pub const DARK: Frames = [[0; 512]; 2];

/// Nível das luzes antes do Blackout. A fumaça não passa por aqui.
fn light_level(id: &str, live: &LiveState) -> f32 {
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

fn value(
    channel: &Channel,
    device: &Device,
    state: &DeviceLive,
    live: &LiveState,
    shade: f32,
) -> u8 {
    let level = light_level(&device.id, live) * shade;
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
    mix_shaded(devices, live, if live.blackout { 0.0 } else { 1.0 })
}

/// `shade` é quanto das luzes o Blackout deixa passar: 1 é tudo, 0 é nada.
/// A fumaça não tem fade: para assim que o Blackout liga.
pub fn mix_shaded(devices: &[Device], live: &LiveState, shade: f32) -> Frames {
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
                *cell = value(channel, device, state, live, shade);
            }
        }
    }
    frames
}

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
