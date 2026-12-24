import { useEffect, useState, type JSX } from "react";
import Adjust from "./components/Adjust";
import ConfirmDialog from "./components/ConfirmDialog";
import Desk from "./components/Desk";
import EditPanel from "./components/EditPanel";
import Logo from "./components/Logo";
import Settings from "./components/Settings";
import Stage from "./components/Stage";
import UpdatePanel from "./components/UpdatePanel";
import { api, appReady } from "./lib/api";
import type { Release } from "./lib/changelog";
import { releaseAll, setEditing, setLive, start, undo, update, useStore } from "./lib/store";
import type { UpdateStatus } from "./lib/types";
import { markReleasesSeen, unseenReleases } from "./lib/whatsNew";

const LINK = {
  off: ["", "Lumikit desconectado"],
  connected: ["ok", "Lumikit conectado"],
  unconfirmed: ["wait", "Enviando, sem confirmação"],
  lost: ["", "Lumikit não responde"],
  failing: ["", "Sinal não está saindo"],
} as const;

// A janela pode carregar um instante antes de o Rust terminar de abrir os arquivos.
async function loadWithRetry(attempts = 30): Promise<void> {
  try {
    start(await api.load());
  } catch (error) {
    if (attempts <= 1) return update({ alert: `O app não abriu direito: ${String(error)}` });
    await new Promise((resolve) => setTimeout(resolve, 100));
    return loadWithRetry(attempts - 1);
  }
}

function App(): JSX.Element {
  const { ready, editing, live, link, canUndo, alert } = useStore();
  const [version, setVersion] = useState("");
  const [status, setStatus] = useState<UpdateStatus>({ state: "idle" });
  const [news, setNews] = useState<Release[]>([]);

  useEffect(() => {
    // Assina antes de buscar o estado atual, para não perder eventos no meio.
    const stopUpdates = api.onUpdateStatus(setStatus);
    const stopLink = api.onLinkStatus((next) => update({ link: next }));
    void api.getVersion().then((current) => {
      setVersion(current);
      setNews(unseenReleases(current, localStorage));
    });
    void loadWithRetry().then(appReady);
    // Trocar de janela com Flash ou fumaça pressionados solta tudo.
    window.addEventListener("blur", releaseAll);
    return () => {
      stopUpdates();
      stopLink();
      window.removeEventListener("blur", releaseAll);
    };
  }, []);

  const [linkClass, linkText] = LINK[link.state];
  return (
    <div id="app" className={editing ? "editing cfg" : ""}>
      <header>
        <Logo />
        <h1>Croma</h1>
        <span className="sp" />
        <button id="net" className={linkClass} onClick={() => update({ settings: "connection" })}><i /><span>{linkText}</span></button>
        <button onClick={() => update({ settings: status.state === "downloaded" ? "updates" : "backup" })}>
          {status.state === "downloaded" ? "Ajustes: atualização pronta" : "Ajustes"}
        </button>
        {editing && <b id="em">Modo de edição</b>}
        {editing && <button disabled={!canUndo} onClick={undo}>Desfazer</button>}
        <button aria-pressed={editing} disabled={!ready} onClick={() => setEditing(!editing)}>{editing ? "Concluir edição" : "Editar"}</button>
        <button id="black" aria-pressed={live.blackout} onClick={() => setLive((next) => void (next.blackout = !next.blackout))}>Apagar tudo</button>
      </header>
      {alert && <div id="alert" role="alert">{alert}</div>}
      {ready && (
        <>
          <main>
            <Stage />
            <Desk />
          </main>
          <aside aria-label="Painel">{editing ? <EditPanel /> : <Adjust />}</aside>
        </>
      )}
      <Settings
        updates={
          <UpdatePanel
            version={version}
            status={status}
            news={news}
            onCheck={() => void api.checkForUpdates()}
            onInstall={api.installUpdate}
            onNewsSeen={() => {
              markReleasesSeen(version, localStorage);
              setNews([]);
            }}
          />
        }
      />
      <ConfirmDialog />
    </div>
  );
}

export default App;
