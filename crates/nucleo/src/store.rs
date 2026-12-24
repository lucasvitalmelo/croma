use crate::live::LiveState;
use crate::show::Show;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const KEEP: usize = 10;
/// Depois disto, uma queda não é mais "no meio do evento" e o app abre apagado.
const RECOVER_WITHIN: Duration = Duration::from_secs(10 * 60);

/// Arquivos do app em uma pasta.
pub struct Store {
    dir: PathBuf,
}

#[derive(Serialize, Deserialize)]
struct SavedLive {
    at: u64,
    clean: bool,
    live: LiveState,
}

#[derive(Serialize, Deserialize)]
struct SavedCopy {
    at: u64,
    reason: String,
    show: Show,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct CopyInfo {
    pub id: String,
    /// Milissegundos desde 1970.
    pub at: u64,
    pub reason: String,
    pub devices: usize,
    pub controls: usize,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_millis() as u64)
}

/// Grava ao lado e troca no fim: uma queda de energia não deixa o arquivo pela metade.
pub fn write_atomic(path: &Path, text: &str) -> io::Result<()> {
    let temporary = path.with_extension("tmp");
    let mut file = fs::File::create(&temporary)?;
    file.write_all(text.as_bytes())?;
    file.sync_all()?;
    drop(file);
    fs::rename(temporary, path)
}

impl Store {
    pub fn open(dir: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(dir.join("copias"))?;
        Ok(Self { dir })
    }

    fn show_path(&self) -> PathBuf {
        self.dir.join("montagem.json")
    }

    /// Devolve a montagem e, se ela estava com problema, um aviso para a pessoa.
    pub fn load_show(&self) -> (Show, Option<String>) {
        let path = self.show_path();
        let result = match fs::read_to_string(&path) {
            Ok(text) => Show::parse(&text),
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                return (Show::default(), None)
            }
            Err(error) => Err(error.to_string()),
        };
        match result {
            Ok(show) => (show, None),
            Err(error) => {
                let kept = format!("montagem-com-problema-{}.json", now());
                let _ = fs::rename(&path, self.dir.join(&kept));
                let notice = format!(
                    "Não deu para abrir a sua montagem: {error} O arquivo foi guardado como {kept}. \
                     Restaure a cópia mais recente abaixo."
                );
                (Show::default(), Some(notice))
            }
        }
    }

    pub fn save_show(&self, show: &Show) -> io::Result<()> {
        write_atomic(&self.show_path(), &serde_json::to_string_pretty(show)?)
    }

    /// `clean` diz que o app foi fechado normalmente.
    pub fn save_live(&self, live: &LiveState, clean: bool) -> io::Result<()> {
        let saved = SavedLive {
            at: now(),
            clean,
            live: live.clone(),
        };
        write_atomic(
            &self.dir.join("ao-vivo.json"),
            &serde_json::to_string(&saved)?,
        )
    }

    /// Depois de uma queda recente, tudo volta. Senão, só cores e movimento.
    pub fn load_live(&self) -> LiveState {
        let saved = fs::read_to_string(self.dir.join("ao-vivo.json"))
            .ok()
            .and_then(|text| serde_json::from_str::<SavedLive>(&text).ok());
        let Some(SavedLive {
            at,
            clean,
            mut live,
        }) = saved
        else {
            return LiveState::default();
        };
        let recent = now().saturating_sub(at) < RECOVER_WITHIN.as_millis() as u64;
        if clean || !recent {
            live.master = 1.0;
            live.blackout = false;
            live.controls.clear();
            live.devices.values_mut().for_each(|d| {
                d.level = 0.0;
                d.strobe = 0.0;
            });
        }
        live
    }

    fn copy_paths(&self) -> Vec<PathBuf> {
        let mut paths: Vec<PathBuf> = fs::read_dir(self.dir.join("copias"))
            .into_iter()
            .flatten()
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.extension().is_some_and(|e| e == "json"))
            .collect();
        paths.sort();
        paths.reverse();
        paths
    }

    fn read_saved(path: &Path) -> Option<SavedCopy> {
        serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
    }

    /// Guarda uma cópia, se houver algo novo. Ficam as 10 últimas.
    pub fn copy(&self, show: &Show, reason: &str) -> io::Result<bool> {
        let paths = self.copy_paths();
        let last = paths.first().and_then(|path| Self::read_saved(path));
        if show.devices.is_empty() || last.as_ref().is_some_and(|copy| copy.show == *show) {
            return Ok(false);
        }
        let at = now().max(last.map_or(0, |copy| copy.at + 1));
        let saved = SavedCopy {
            at,
            reason: reason.into(),
            show: show.clone(),
        };
        let path = self.dir.join("copias").join(format!("{at:015}.json"));
        write_atomic(&path, &serde_json::to_string(&saved)?)?;
        for old in self.copy_paths().into_iter().skip(KEEP) {
            fs::remove_file(old)?;
        }
        Ok(true)
    }

    pub fn copies(&self) -> Vec<CopyInfo> {
        self.copy_paths()
            .iter()
            .filter_map(|path| {
                let saved = Self::read_saved(path)?;
                Some(CopyInfo {
                    id: path.file_stem()?.to_str()?.into(),
                    at: saved.at,
                    reason: saved.reason,
                    devices: saved.show.devices.len(),
                    controls: saved.show.controls.len(),
                })
            })
            .collect()
    }

    pub fn read_copy(&self, id: &str) -> Result<Show, String> {
        let path = self
            .copy_paths()
            .into_iter()
            .find(|path| path.file_stem().is_some_and(|stem| stem == id))
            .ok_or("Esta cópia não existe mais.")?;
        let show = Self::read_saved(&path)
            .ok_or("Não deu para ler esta cópia.")?
            .show;
        show.check()?;
        Ok(show)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::live::DeviceLive;
    use crate::show::tests::sample;

    /// Pasta própria de cada teste, apagada no fim.
    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> (Self, Store) {
            let dir = std::env::temp_dir().join(format!("mesa-{name}-{}", std::process::id()));
            (Self(dir.clone()), Store::open(dir).unwrap())
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn primeira_vez_abre_vazio_e_depois_lembra() {
        let (_folder, store) = Folder::new("primeira");
        assert_eq!(store.load_show(), (Show::default(), None));
        store.save_show(&sample()).unwrap();
        assert_eq!(store.load_show(), (sample(), None));
    }

    #[test]
    fn arquivo_estragado_e_preservado() {
        let (folder, store) = Folder::new("estragado");
        fs::write(store.show_path(), "{ pela metade").unwrap();
        let (show, notice) = store.load_show();
        assert_eq!(show, Show::default());
        assert!(notice.is_some());
        let kept = fs::read_dir(&folder.0).unwrap().flatten().any(|e| {
            e.file_name()
                .to_string_lossy()
                .starts_with("montagem-com-problema")
        });
        assert!(kept);
    }

    #[test]
    fn guarda_as_dez_ultimas_copias_sem_repetir() {
        let (_folder, store) = Folder::new("copias");
        assert!(!store.copy(&Show::default(), "vazio").unwrap());
        for n in 0..12 {
            let mut show = sample();
            show.devices[0].x = f64::from(n);
            assert!(store.copy(&show, "teste").unwrap());
            assert!(!store.copy(&show, "teste").unwrap());
        }
        let copies = store.copies();
        assert_eq!(copies.len(), 10);
        assert_eq!(store.read_copy(&copies[0].id).unwrap().devices[0].x, 11.0);
        assert!(store.read_copy("outra").is_err());
    }

    #[test]
    fn so_recupera_os_niveis_depois_de_uma_queda() {
        let (_folder, store) = Folder::new("queda");
        let state = DeviceLive {
            level: 0.8,
            color: [1, 2, 3],
            ..Default::default()
        };
        let live = LiveState {
            devices: [("a".into(), state)].into(),
            controls: [("grupo".into(), 0.8)].into(),
            master: 0.5,
            blackout: true,
            ..Default::default()
        };
        store.save_live(&live, false).unwrap();
        let back = store.load_live();
        assert_eq!(
            (back.devices["a"].level, back.master, back.blackout),
            (0.8, 0.5, true)
        );
        assert_eq!(back.controls["grupo"], 0.8);

        store.save_live(&live, true).unwrap();
        let back = store.load_live();
        assert_eq!(
            (back.devices["a"].level, back.master, back.blackout),
            (0.0, 1.0, false)
        );
        assert!(back.controls.is_empty());
        assert_eq!(back.devices["a"].color, [1, 2, 3]);
    }
}
