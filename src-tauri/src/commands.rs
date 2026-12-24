use std::collections::HashSet;

use nucleo::live::LiveState;
use nucleo::show::Show;
use nucleo::store::{CopyInfo, write_atomic};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::link::{LinkStatus, SearchResult};
use crate::state::{self, AppState};
use crate::updater::{self, UpdateStatus};
use crate::splash;

#[derive(Serialize)]
pub struct Initial {
    show: Show,
    live: LiveState,
    link: LinkStatus,
    notice: Option<String>,
}

#[tauri::command]
pub fn load(state: State<AppState>) -> Initial {
    Initial {
        show: state.show.lock().unwrap().clone(),
        live: state.engine.live(),
        link: state.link.status(),
        notice: state.notice.clone(),
    }
}

#[tauri::command]
pub fn save_show(state: State<AppState>, show: Show) -> Result<(), String> {
    show.check()?;
    state.engine.set_devices(show.plain_devices());
    let saved = state.store.save_show(&show);
    *state.show.lock().unwrap() = show;
    saved.map_err(|error| format!("Não deu para salvar a montagem: {error}"))
}

#[tauri::command]
pub fn set_live(state: State<AppState>, live: LiveState) {
    state.engine.set_live(live);
}

#[tauri::command]
pub fn hold(state: State<AppState>, ids: HashSet<String>, identify: Option<String>) {
    state.engine.hold(ids, identify);
}

/// Roda fora da thread principal: procura, conexão e janelas de arquivo demoram.
async fn outside<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(AppHandle) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || work(app))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn search(app: AppHandle) -> Result<SearchResult, String> {
    outside(app, |app| app.state::<AppState>().link.search()).await
}

#[tauri::command]
pub async fn connect(app: AppHandle, ip: String, universes: [u16; 2]) -> Result<LinkStatus, String> {
    outside(app, move |app| {
        let ip = ip.parse().map_err(|_| "Digite um endereço como 192.168.0.30.")?;
        if universes.iter().any(|u| *u > 255) {
            return Err("O universo vai de 0 a 255.".into());
        }
        let state = app.state::<AppState>();
        state.link.connect(state.engine.clone(), ip, universes)?;
        Ok(state.link.status())
    })
    .await
}

#[tauri::command]
pub async fn disconnect(app: AppHandle) -> Result<LinkStatus, String> {
    outside(app, |app| {
        let state = app.state::<AppState>();
        state.turn_off();
        Ok(state.link.status())
    })
    .await
}

#[tauri::command]
pub fn copies(state: State<AppState>) -> Vec<CopyInfo> {
    state.store.copies()
}

#[tauri::command]
pub fn make_copy(state: State<AppState>, show: Show, reason: String) -> Result<bool, String> {
    state.store.copy(&show, &reason).map_err(|error| format!("Não deu para guardar a cópia: {error}"))
}

#[tauri::command]
pub fn read_copy(state: State<AppState>, id: String) -> Result<Show, String> {
    state.store.read_copy(&id)
}

/// Devolve falso se a pessoa cancelou.
#[tauri::command]
pub async fn export_show(app: AppHandle, show: Show, name: String) -> Result<bool, String> {
    outside(app, move |app| {
        let Some(path) = app
            .dialog()
            .file()
            .set_title("Salvar arquivo de backup")
            .set_file_name(name)
            .add_filter("Backup do Croma", &["json"])
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = path.into_path().map_err(|error| error.to_string())?;
        let text = serde_json::to_string_pretty(&show).map_err(|error| error.to_string())?;
        write_atomic(&path, &text).map_err(|error| format!("Não deu para salvar o arquivo: {error}"))?;
        Ok(true)
    })
    .await
}

/// Só lê e confere. Quem troca a montagem é a tela, depois de a pessoa confirmar.
#[tauri::command]
pub async fn import_show(app: AppHandle) -> Result<Option<Show>, String> {
    outside(app, |app| {
        let Some(path) = app
            .dialog()
            .file()
            .set_title("Abrir um backup")
            .add_filter("Backup do Croma", &["json"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = path.into_path().map_err(|error| error.to_string())?;
        let text = std::fs::read_to_string(path)
            .map_err(|_| "Não deu para ler este arquivo.".to_string())?;
        Show::parse(&text).map(Some)
    })
    .await
}

#[tauri::command]
pub fn get_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn get_update_status(app: AppHandle) -> UpdateStatus {
    updater::status(&app)
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) {
    updater::check(app, true).await;
}

#[tauri::command]
pub fn install_update(app: AppHandle) {
    state::request_install(&app);
}

// O front chama ao montar; libera a troca da splash pela janela principal.
#[tauri::command]
pub async fn app_ready(app: AppHandle) {
    splash::finish(&app, "front pronto").await;
}
