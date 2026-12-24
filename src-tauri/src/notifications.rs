use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use crate::windows;

// Precisa ser registrado antes do primeiro toast. No Windows o clique só chega
// enquanto o toast está na tela, não depois que ele vai para a Central de Ações.
pub fn init(app: &AppHandle) {
    let handle = app.clone();
    if let Err(error) = app
        .notification()
        .on_action(move |_action| windows::show_main(&handle))
    {
        log::warn!("[notificação] clique não registrado: {error}");
    }
}

pub fn show(app: &AppHandle, title: &str, body: &str) {
    if let Err(error) = app.notification().builder().title(title).body(body).show() {
        log::error!("[notificação] {error}");
    }
}
