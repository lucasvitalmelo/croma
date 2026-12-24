import { useEffect, useState, type JSX } from "react";
import { api } from "../lib/api";
import { ask, get, replaceShow, snap, update, useStore } from "../lib/store";
import type { CopyInfo, Show } from "../lib/types";

const when = (at: number) => new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fileName = (d = new Date()) =>
  `croma-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`;

function BackupPage(): JSX.Element {
  const { show, notice } = useStore();
  const [copies, setCopies] = useState<CopyInfo[]>([]);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");

  async function run(work: () => Promise<string | void>): Promise<void> {
    setProblem("");
    setMessage("");
    try {
      setMessage((await work()) ?? "");
      setCopies(await api.copies());
    } catch (error) {
      setProblem(String(error));
    }
  }
  useEffect(() => void run(async () => {}), []);

  async function swap(next: Show, reason: string): Promise<string> {
    const current = get().show;
    // Sem a cópia de segurança, a troca não acontece.
    await api.makeCopy(current, reason);
    snap();
    replaceShow({ ...next, connection: current.connection.ip ? current.connection : next.connection });
    update({ notice: "" });
    const { connection } = get().show;
    if (get().link.state === "off" && connection.ip) update({ link: await api.connect(connection.ip, connection.universes) });
    return "Pronto, a montagem foi trocada.";
  }

  const importFile = () =>
    run(async () => {
      const next = await api.importShow();
      if (!next) return;
      ask(
        "Usar este backup?",
        `Ele tem ${count(next.devices.length, "dispositivo", "dispositivos")} e ${count(next.controls.length, "controle", "controles")}. A montagem atual é guardada como cópia antes da troca.`,
        () => void run(() => swap(next, "Antes de abrir um backup")),
        "Usar",
      );
    });
  const restore = (copy: CopyInfo) =>
    ask("Restaurar esta cópia?", "A montagem atual é guardada como cópia antes da troca.", () => void run(async () => swap(await api.readCopy(copy.id), "Antes de restaurar")), "Restaurar");

  return (
    <>
      <h2>Backup</h2>
      {notice && <div className="err" role="alert">{notice}</div>}
      <p>Tudo fica em um arquivo só: dispositivos, linhas, atalhos, controles, cores, posições e conexão.</p>
      <div className="act">
        <button className="pri" onClick={() => void run(async () => ((await api.exportShow(show, fileName())) ? "Arquivo salvo." : undefined))}>
          Salvar arquivo de backup
        </button>
        <button onClick={() => void importFile()}>Abrir um backup</button>
      </div>
      <div aria-live="polite">{message && <small>{message}</small>}{problem && <div className="err">{problem}</div>}</div>
      <div className="hd">
        <h3>Cópias automáticas</h3>
        <button
          onClick={() =>
            void run(async () =>
              (await api.makeCopy(show, "Feita por você")) ? "Cópia guardada." : show.devices.length ? "Nada mudou desde a última cópia." : "O palco ainda está vazio.",
            )
          }
        >
          Fazer cópia agora
        </button>
      </div>
      {copies.length ? (
        <div className="rows">
          {copies.map((c) => (
            <div key={c.id}>
              <div>
                {when(c.at)}
                <br />
                <small>{`${c.reason}, ${count(c.devices, "dispositivo", "dispositivos")}, ${count(c.controls, "controle", "controles")}`}</small>
              </div>
              <span className="sp" />
              <button onClick={() => restore(c)}>Restaurar</button>
            </div>
          ))}
        </div>
      ) : (
        <small>O app guarda uma cópia sempre que você conclui uma edição. Ainda não há nenhuma.</small>
      )}
    </>
  );
}

export default BackupPage;
