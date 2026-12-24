use crate::config::Device;
use crate::live::LiveState;
use crate::mixer::{self, Frames};
use std::collections::HashSet;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Sem confirmação da tela neste tempo, Flash e fumaça soltam sozinhos.
pub const HOLD_LIMIT: Duration = Duration::from_millis(500);

#[derive(Default)]
struct Inner {
    devices: Vec<Device>,
    live: LiveState,
    held_at: Option<Instant>,
    dark: bool,
}

/// Dono do que está indo para as luzes. A tela só manda mudanças.
#[derive(Default)]
pub struct Engine(Mutex<Inner>);

impl Engine {
    pub fn set_devices(&self, devices: Vec<Device>) {
        self.0.lock().unwrap().devices = devices;
    }

    /// Troca níveis, cores e movimento. Os botões pressionados não mudam por aqui.
    pub fn set_live(&self, live: LiveState) {
        let mut inner = self.0.lock().unwrap();
        inner.live = LiveState {
            held: std::mem::take(&mut inner.live.held),
            identify: inner.live.identify.take(),
            ..live
        };
    }

    pub fn live(&self) -> LiveState {
        self.0.lock().unwrap().live.clone()
    }

    /// A tela repete esta chamada enquanto o botão está pressionado.
    pub fn hold(&self, ids: HashSet<String>, identify: Option<String>) {
        let mut inner = self.0.lock().unwrap();
        inner.live.held = ids;
        inner.live.identify = identify;
        inner.held_at = Some(Instant::now());
    }

    /// Apaga as luzes sem mexer no movimento, para encerrar.
    pub fn set_dark(&self, dark: bool) {
        self.0.lock().unwrap().dark = dark;
    }

    pub fn frames(&self) -> Frames {
        self.frames_at(Instant::now())
    }

    fn frames_at(&self, now: Instant) -> Frames {
        let mut inner = self.0.lock().unwrap();
        if inner
            .held_at
            .is_some_and(|at| now.saturating_duration_since(at) > HOLD_LIMIT)
        {
            inner.live.held.clear();
            inner.live.identify = None;
            inner.held_at = None;
        }
        if inner.dark {
            let live = LiveState {
                blackout: true,
                ..inner.live.clone()
            };
            return mixer::mix(&inner.devices, &live);
        }
        mixer::mix(&inner.devices, &inner.live)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{Channel, Kind};
    use crate::live::DeviceLive;

    fn engine() -> Engine {
        let engine = Engine::default();
        engine.set_devices(vec![Device {
            id: "f".into(),
            kind: Kind::Smoke,
            label: "F1".into(),
            output: 1,
            address: 1,
            channels: vec![Channel::Smoke, Channel::Pan { inverted: false }],
        }]);
        let state = DeviceLive {
            level: 1.0,
            pan: 1.0,
            ..Default::default()
        };
        engine.set_live(LiveState {
            devices: [("f".into(), state)].into(),
            ..Default::default()
        });
        engine
    }

    #[test]
    fn fumaca_solta_sozinha_se_a_tela_travar() {
        let engine = engine();
        engine.hold(["f".to_string()].into(), None);
        let now = Instant::now();
        assert_eq!(engine.frames_at(now)[0][0], 255);
        assert_eq!(engine.frames_at(now + HOLD_LIMIT * 2)[0][0], 0);
        assert_eq!(engine.frames_at(now)[0][0], 0);
    }

    #[test]
    fn mexer_em_um_fader_nao_solta_o_botao() {
        let engine = engine();
        engine.hold(["f".to_string()].into(), None);
        engine.set_live(engine.live());
        assert_eq!(engine.frames()[0][0], 255);
    }

    #[test]
    fn encerrar_apaga_mas_nao_move() {
        let engine = engine();
        engine.hold(["f".to_string()].into(), None);
        engine.set_dark(true);
        assert_eq!(engine.frames()[0][..2], [0, 255]);
    }
}
