use tauri::{AppHandle, Manager};

use crate::splash::SplashState;

// Enquanto a splash está na tela, quem mostra a principal é o splash.rs.
pub fn show_main(app: &AppHandle) {
    if !app.state::<SplashState>().is_done() {
        log::info!("[janela] pedido para mostrar a principal ignorado: splash ainda na tela");
        return;
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}
