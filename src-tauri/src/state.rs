use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use nucleo::engine::Engine;
use nucleo::live::LiveState;
use nucleo::show::Show;
use nucleo::store::Store;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use crate::link::Link;

const SAVE_LIVE_EVERY: Duration = Duration::from_secs(2);
/// Regrava mesmo sem mudança, para uma queda contar como recente.
const TOUCH_LIVE_EVERY: Duration = Duration::from_secs(60);
const FADE: Duration = Duration::from_millis(500);

pub struct AppState {
    pub engine: Arc<Engine>,
    pub store: Store,
    pub show: Mutex<Show>,
    pub notice: Option<String>,
    pub link: Link,
    closing: AtomicBool,
}

impl AppState {
    pub fn open(store: Store) -> Self {
        let (show, notice) = store.load_show();
        let engine = Arc::new(Engine::default());
        engine.set_devices(show.plain_devices());
        engine.set_live(store.load_live());
        Self {
            engine,
            store,
            show: Mutex::new(show),
            notice,
            link: Link::default(),
            closing: AtomicBool::new(false),
        }
    }

    pub fn reconnect(&self) {
        let connection = self.show.lock().unwrap().connection.clone();
        let Some(ip) = connection.ip.and_then(|ip| ip.parse().ok()) else {
            return;
        };
        if let Err(error) = self.link.connect(self.engine.clone(), ip, connection.universes) {
            log::error!("[lumikit] não reconectou: {error}");
        }
    }

    /// Apaga as luzes, sem mover os beams, e para de enviar.
    pub fn turn_off(&self) {
        if self.link.is_on() {
            self.engine.set_dark(true);
            std::thread::sleep(FADE);
            self.link.disconnect();
            self.engine.set_dark(false);
        }
    }

    pub fn save_clean(&self) {
        if let Err(error) = self.store.save_live(&self.engine.live(), true) {
            log::error!("[arquivos] estado ao vivo não salvo: {error}");
        }
    }
}

pub fn start_saving(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let mut last: Option<(LiveState, Instant)> = None;
        loop {
            let live = LiveState { held: Default::default(), identify: None, ..state.engine.live() };
            let due = last
                .as_ref()
                .is_none_or(|(saved, at)| *saved != live || at.elapsed() > TOUCH_LIVE_EVERY);
            if due && !state.closing.load(Ordering::SeqCst) {
                if let Err(error) = state.store.save_live(&live, false) {
                    log::error!("[arquivos] estado ao vivo não salvo: {error}");
                }
                last = Some((live, Instant::now()));
            }
            std::thread::sleep(SAVE_LIVE_EVERY);
        }
    });
}

/// Pergunta em uma janela do Windows, para funcionar mesmo se a tela travar.
fn may_turn_off(app: &AppHandle, action: &str) -> bool {
    !app.state::<AppState>().link.is_on()
        || app
            .dialog()
            .message("As luzes controladas por este app vão se apagar.")
            .title(action)
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(action.into(), "Cancelar".into()))
            .blocking_show()
}

pub fn request_quit(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        if state.closing.swap(true, Ordering::SeqCst) {
            return;
        }
        if may_turn_off(&app, "Fechar o Croma") {
            state.turn_off();
            state.save_clean();
            app.exit(0);
        } else {
            state.closing.store(false, Ordering::SeqCst);
        }
    });
}

/// Instalar encerra o app, então segue a mesma regra de fechar.
pub fn request_install(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        if may_turn_off(&app, "Instalar a atualização") {
            let state = app.state::<AppState>();
            state.turn_off();
            state.save_clean();
            crate::updater::install(&app);
            // Só chega aqui se a instalação não começou.
            state.reconnect();
        }
    });
}
