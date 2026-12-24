mod children;
mod commands;
mod link;
mod notifications;
mod splash;
mod state;
mod tray;
mod updater;
mod windows;

use nucleo::store::Store;
use tauri::{Manager, WindowEvent};
use tauri_plugin_log::{Target, TargetKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    children::tie();
    tauri::Builder::default()
        // Precisa ser o primeiro plugin. Reabrir pelo atalho mostra a janela e verifica updates.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            windows::show_main(app);
            let app = app.clone();
            tauri::async_runtime::spawn(async move { updater::check(app, false).await });
        }))
        .plugin(
            tauri_plugin_log::Builder::new()
                .targets([
                    Target::new(TargetKind::Stdout),
                    Target::new(TargetKind::LogDir { file_name: Some("croma".into()) }),
                ])
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::UpdaterState::default())
        .manage(splash::SplashState::new())
        // Fechar apaga as luzes, então pergunta antes se houver envio.
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                state::request_quit(window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::load,
            commands::save_show,
            commands::set_live,
            commands::hold,
            commands::search,
            commands::connect,
            commands::disconnect,
            commands::copies,
            commands::make_copy,
            commands::read_copy,
            commands::export_show,
            commands::import_show,
            commands::get_version,
            commands::get_update_status,
            commands::check_for_updates,
            commands::install_update,
            commands::app_ready,
        ])
        .setup(|app| {
            let handle = app.handle();
            log::info!("[app] iniciando versão {}", app.package_info().version);
            let state = state::AppState::open(Store::open(app.path().app_data_dir()?)?);
            state.reconnect();
            app.manage(state);
            state::start_saving(handle);
            link::watch(handle);
            splash::mark_shown(handle);
            notifications::init(handle);
            tray::create(handle)?;
            splash::start_timeout(handle);
            updater::start(handle);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
