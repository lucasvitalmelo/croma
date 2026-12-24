import { useEffect, useRef, type JSX, type ReactNode } from "react";
import { update, useStore, type State } from "../lib/store";
import BackupPage from "./BackupPage";
import ConnectionPage from "./ConnectionPage";

const PAGES: [NonNullable<State["settings"]>, string][] = [["connection", "Conexão"], ["backup", "Backup"], ["updates", "Atualização"]];

function Settings({ updates }: { updates: ReactNode }): JSX.Element | null {
  const { settings } = useStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const shown = settings !== null;
  useEffect(() => {
    if (shown) dialog.current?.showModal();
  }, [shown]);
  if (!settings) return null;
  const close = () => update({ settings: null });
  return (
    <dialog id="set" ref={dialog} aria-labelledby="stt" onClose={(e) => e.target === e.currentTarget && close()}>
      <header>
        <h2 id="stt">Ajustes</h2>
        <button onClick={close}>Fechar</button>
      </header>
      <nav>
        {PAGES.map(([page, name]) => (
          <button key={page} aria-pressed={settings === page} onClick={() => update({ settings: page })}>{name}</button>
        ))}
      </nav>
      <div id="sb">{settings === "connection" ? <ConnectionPage /> : settings === "backup" ? <BackupPage /> : updates}</div>
    </dialog>
  );
}

export default Settings;
