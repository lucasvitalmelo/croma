//! O WebView2 roda em outro processo. Se o app cair, esse processo pode ficar travado por
//! minutos e impedir a reabertura. Aqui os dois são amarrados: um não sobrevive ao outro.

#[cfg(windows)]
mod job {
    use std::mem::size_of;
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    pub struct Job(HANDLE);

    // O identificador de um Job pode ser usado de qualquer thread.
    unsafe impl Send for Job {}
    unsafe impl Sync for Job {}

    impl Job {
        pub fn new() -> Option<Self> {
            let handle = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
            (!handle.is_null()).then_some(Self(handle))
        }

        /// Com `true`, tudo que está no Job termina quando o Windows fecha o último identificador.
        pub fn end_together(&self, on: bool) -> bool {
            let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            if on {
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            }
            unsafe {
                SetInformationJobObject(
                    self.0,
                    JobObjectExtendedLimitInformation,
                    (&raw const info).cast(),
                    size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                ) != 0
            }
        }

        /// Os processos abertos depois por ele entram junto.
        pub fn add(&self, process: HANDLE) -> bool {
            unsafe { AssignProcessToJobObject(self.0, process) != 0 }
        }
    }

    impl Drop for Job {
        fn drop(&mut self) {
            unsafe { CloseHandle(self.0) };
        }
    }
}

#[cfg(windows)]
static JOB: std::sync::OnceLock<job::Job> = std::sync::OnceLock::new();

/// Precisa rodar antes de abrir qualquer janela.
#[cfg(windows)]
pub fn tie() {
    use windows_sys::Win32::System::Threading::GetCurrentProcess;
    let Some(job) = job::Job::new() else { return };
    if job.end_together(true) && job.add(unsafe { GetCurrentProcess() }) {
        let _ = JOB.set(job);
    }
}

/// O instalador de atualização é aberto pelo app e precisa continuar depois que ele fecha.
#[cfg(windows)]
pub fn end_together(on: bool) {
    if let Some(job) = JOB.get() {
        job.end_together(on);
    }
}

#[cfg(not(windows))]
pub fn tie() {}
#[cfg(not(windows))]
pub fn end_together(_on: bool) {}

#[cfg(all(test, windows))]
mod tests {
    use super::job::Job;
    use std::os::windows::io::AsRawHandle;
    use std::process::{Child, Command, Stdio};
    use std::time::Duration;

    fn child_in(job: &Job) -> Child {
        let child = Command::new("ping").args(["-n", "30", "127.0.0.1"]).stdout(Stdio::null()).spawn().unwrap();
        assert!(job.add(child.as_raw_handle()));
        child
    }

    #[test]
    fn o_filho_termina_junto_com_o_app() {
        let job = Job::new().unwrap();
        assert!(job.end_together(true));
        let mut child = child_in(&job);
        assert!(child.try_wait().unwrap().is_none());
        drop(job);
        std::thread::sleep(Duration::from_millis(300));
        assert!(child.try_wait().unwrap().is_some());
    }

    #[test]
    fn o_instalador_continua_depois_que_o_app_fecha() {
        let job = Job::new().unwrap();
        job.end_together(true);
        let mut child = child_in(&job);
        assert!(job.end_together(false));
        drop(job);
        std::thread::sleep(Duration::from_millis(300));
        let alive = child.try_wait().unwrap().is_none();
        let _ = child.kill();
        assert!(alive);
    }
}
