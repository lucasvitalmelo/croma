use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};

const MIN_VISIBLE: Duration = Duration::from_millis(2500);
const MAX_WAIT: Duration = Duration::from_secs(10);

pub struct SplashState {
    shown_at: OnceLock<Instant>,
    done: AtomicBool,
}

impl SplashState {
    pub fn new() -> Self {
        Self {
            shown_at: OnceLock::new(),
            done: AtomicBool::new(false),
        }
    }

    pub fn is_done(&self) -> bool {
        self.done.load(Ordering::SeqCst)
    }
}

// Chamado no setup, quando a splash (a primeira janela criada) já está na tela. O tempo
// mínimo conta daqui: contar do início do processo gastava o mínimo com a criação do WebView.
pub fn mark_shown(app: &AppHandle) {
    let _ = app.state::<SplashState>().shown_at.set(Instant::now());
}

// Teto: se o front não avisar que montou, troca a splash pela principal mesmo assim.
pub fn start_timeout(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(MAX_WAIT).await;
        finish(&app, "teto de 10s").await;
    });
}

// Mostra a principal e fecha a splash, respeitando o tempo mínimo (evita piscar).
// A splash precisa vir antes da principal em app.windows do tauri.conf.json: o Tauri cria
// as janelas nessa ordem, e o front da principal pode chamar app_ready antes de a próxima
// janela existir. Com a splash depois, ela não era encontrada aqui e ficava na tela.
pub async fn finish(app: &AppHandle, reason: &str) {
    let remaining = {
        let state = app.state::<SplashState>();
        if state.done.swap(true, Ordering::SeqCst) {
            log::info!("[splash] {reason}: troca já feita");
            return;
        }
        let shown_at = *state.shown_at.get_or_init(Instant::now);
        MIN_VISIBLE.saturating_sub(shown_at.elapsed())
    };
    log::info!("[splash] {reason}: troca em {} ms", remaining.as_millis());
    tokio::time::sleep(remaining).await;

    match app.get_webview_window("main") {
        Some(main) => {
            // Maximiza ainda escondida: assim ela já aparece em tela cheia, sem piscar no tamanho padrão.
            if let Err(error) = main.maximize() {
                log::error!("[splash] não maximizou a principal: {error}");
            }
            if let Err(error) = main.show() {
                log::error!("[splash] não mostrou a principal: {error}");
            }
            let _ = main.set_focus();
        }
        None => log::error!("[splash] janela principal não encontrada"),
    }
    // destroy() não dispara CloseRequested, então não passa pelo "fechar = esconder".
    match app.get_webview_window("splashscreen") {
        Some(splash) => match splash.destroy() {
            Ok(()) => log::info!("[splash] splash fechada"),
            Err(error) => log::error!("[splash] não fechou a splash: {error}"),
        },
        None => log::warn!("[splash] janela da splash não encontrada"),
    }
}
