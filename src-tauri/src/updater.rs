use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::notifications;

const CHECK_INTERVAL: Duration = Duration::from_secs(60 * 60);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const READ_TIMEOUT: Duration = Duration::from_secs(30);
// Injetado pelo CI na compilação; ausente no build local.
const UPDATER_REPO: Option<&str> = option_env!("UPDATER_REPO");

type BoxError = Box<dyn std::error::Error + Send + Sync>;

#[derive(Clone, Default, Serialize)]
#[serde(tag = "state", rename_all = "kebab-case")]
pub enum UpdateStatus {
    #[default]
    Idle,
    Checking,
    // notes: o CHANGELOG.md da versão nova (vem do latest.json); o front filtra o que é novo para quem está instalado.
    Available { version: String, notes: String },
    NotAvailable,
    Downloading { percent: u8 },
    Downloaded { version: String, notes: String },
    Error { message: String },
}

#[derive(Default)]
struct Data {
    status: UpdateStatus,
    // Erros só aparecem na tela quando o usuário pediu a verificação.
    user_initiated: bool,
    pending: Option<Update>,
    downloaded: Option<Vec<u8>>,
}

#[derive(Default)]
pub struct UpdaterState {
    data: Mutex<Data>,
}

pub fn status(app: &AppHandle) -> UpdateStatus {
    app.state::<UpdaterState>().data.lock().unwrap().status.clone()
}

fn emit(app: &AppHandle, status: UpdateStatus) {
    if let Err(error) = app.emit("update-status", status) {
        log::warn!("[updater] evento não enviado: {error}");
    }
}

fn set_status(app: &AppHandle, status: UpdateStatus) {
    app.state::<UpdaterState>().data.lock().unwrap().status = status.clone();
    emit(app, status);
}

fn fail(app: &AppHandle, message: &str, error: impl std::fmt::Display) {
    log::error!("[updater] {error}");
    let user_initiated = app.state::<UpdaterState>().data.lock().unwrap().user_initiated;
    let status = if user_initiated {
        UpdateStatus::Error { message: message.into() }
    } else {
        UpdateStatus::Idle
    };
    set_status(app, status);
}

// Verifica ao iniciar e depois a cada 1h.
pub fn start(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            check(app.clone(), false).await;
            tokio::time::sleep(CHECK_INTERVAL).await;
        }
    });
}

pub async fn check(app: AppHandle, manual: bool) {
    let Some(repo) = UPDATER_REPO else {
        if manual {
            set_status(&app, UpdateStatus::Error { message: "Updates não configurados neste build.".into() });
        }
        return;
    };

    {
        let state = app.state::<UpdaterState>();
        let mut data = state.data.lock().unwrap();
        match data.status {
            // Update já anunciado, em download ou pronto: não verificar de novo.
            UpdateStatus::Available { .. }
            | UpdateStatus::Downloading { .. }
            | UpdateStatus::Downloaded { .. } => return,
            // Já há uma verificação em andamento; não iniciar outra nem rebaixar uma manual.
            UpdateStatus::Checking => {
                if manual {
                    data.user_initiated = true;
                }
                return;
            }
            _ => {}
        }
        data.user_initiated = manual;
        data.status = UpdateStatus::Checking;
    }
    emit(&app, UpdateStatus::Checking);

    match find_update(&app, repo).await {
        Ok(Some(update)) => {
            let version = update.version.clone();
            let notes = update.body.clone().unwrap_or_default();
            app.state::<UpdaterState>().data.lock().unwrap().pending = Some(update);
            set_status(&app, UpdateStatus::Available { version, notes });
            // Baixa sem perguntar; o usuário só decide quando reiniciar para instalar.
            download(app).await;
        }
        Ok(None) => set_status(&app, UpdateStatus::NotAvailable),
        Err(error) => fail(&app, "Não foi possível verificar atualizações.", error),
    }
}

async fn find_update(app: &AppHandle, repo: &str) -> Result<Option<Update>, BoxError> {
    let update = app
        .updater_builder()
        .endpoints(vec![manifest_url(repo)?])?
        .header("User-Agent", "croma")?
        // Sem timeout, uma conexão travada deixaria o status em "checking" para sempre.
        // Não usar timeout() do builder: ele é total e cortaria o download do instalador.
        .configure_client(|client| {
            client
                .connect_timeout(CONNECT_TIMEOUT)
                .read_timeout(READ_TIMEOUT)
        })
        .build()?
        .check()
        .await?;
    Ok(update)
}

// A última release publicada, sem login: só funciona com o repositório público.
fn manifest_url(repo: &str) -> Result<Url, BoxError> {
    Ok(Url::parse(&format!("https://github.com/{repo}/releases/latest/download/latest.json"))?)
}

// Erros no download seguem a mesma regra da verificação que o disparou: só aparecem
// na tela se o usuário pediu a verificação.
async fn download(app: AppHandle) {
    let update = {
        let state = app.state::<UpdaterState>();
        let mut data = state.data.lock().unwrap();
        if !matches!(data.status, UpdateStatus::Available { .. }) {
            return;
        }
        let Some(update) = data.pending.take() else {
            return;
        };
        data.status = UpdateStatus::Downloading { percent: 0 };
        update
    };
    emit(&app, UpdateStatus::Downloading { percent: 0 });

    let mut received: u64 = 0;
    let mut last_percent = 0;
    let result = update
        .download(
            |chunk_length, content_length| {
                received += chunk_length as u64;
                let Some(total) = content_length.filter(|total| *total > 0) else {
                    return;
                };
                let percent = (received * 100 / total).min(100) as u8;
                // Só emite quando o percentual muda, para não inundar o front de eventos.
                if percent != last_percent {
                    last_percent = percent;
                    set_status(&app, UpdateStatus::Downloading { percent });
                }
            },
            || {},
        )
        .await;

    match result {
        Ok(bytes) => {
            let version = update.version.clone();
            let notes = update.body.clone().unwrap_or_default();
            {
                let state = app.state::<UpdaterState>();
                let mut data = state.data.lock().unwrap();
                data.pending = Some(update);
                data.downloaded = Some(bytes);
            }
            set_status(&app, UpdateStatus::Downloaded { version: version.clone(), notes });
            notifications::show(
                &app,
                "Atualização pronta",
                &format!("A versão {version} foi baixada. Reinicie o app para instalar."),
            );
        }
        Err(error) => fail(&app, "Não foi possível baixar a atualização.", error),
    }
}

pub fn install(app: &AppHandle) {
    let (update, bytes) = {
        let state = app.state::<UpdaterState>();
        let mut data = state.data.lock().unwrap();
        if !matches!(data.status, UpdateStatus::Downloaded { .. }) {
            return;
        }
        (data.pending.take(), data.downloaded.take())
    };
    let (Some(update), Some(bytes)) = (update, bytes) else {
        return;
    };
    // No Windows, install() abre o instalador NSIS e encerra o processo; o instalador reabre o app.
    crate::children::end_together(false);
    if let Err(error) = update.install(bytes) {
        crate::children::end_together(true);
        fail(app, "Não foi possível instalar a atualização.", error);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn busca_a_ultima_release_publica_do_repositorio() {
        assert_eq!(
            manifest_url("dono/app").unwrap().as_str(),
            "https://github.com/dono/app/releases/latest/download/latest.json"
        );
    }
}
