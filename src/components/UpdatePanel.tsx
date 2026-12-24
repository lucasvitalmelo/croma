import type { JSX } from "react";
import type { Release } from "../lib/changelog";
import type { UpdateStatus } from "../lib/types";

interface Props {
  version: string;
  status: UpdateStatus;
  news: Release[];
  onCheck(): void;
  onInstall(): void;
  onNewsSeen(): void;
}

function describe(status: UpdateStatus): string {
  switch (status.state) {
    case "idle":
      return "";
    case "checking":
      return "Procurando atualização...";
    case "not-available":
      return "Você está na versão mais recente.";
    case "available":
      return `Versão ${status.version} encontrada.`;
    case "downloading":
      return `Baixando atualização: ${status.percent}%`;
    case "downloaded":
      return `Versão ${status.version} pronta para instalar.`;
    case "error":
      return status.message;
  }
}

function UpdatePanel({ version, status, news, onCheck, onInstall, onNewsSeen }: Props): JSX.Element {
  const busy = ["checking", "available", "downloading"].includes(status.state);
  return (
    <>
      <h2>Atualização</h2>
      <p>{`Você usa a versão ${version}. Instalar uma nova reinicia o app e apaga as luzes, então deixe para depois do evento.`}</p>
      <p role="status">{describe(status)}</p>
      {status.state === "downloaded" ? (
        <button onClick={onInstall}>Reiniciar e instalar</button>
      ) : (
        <button onClick={onCheck} disabled={busy}>
          Verificar atualização
        </button>
      )}
      {news.length > 0 && (
        <>
          <h3>Novidades</h3>
          <ul>{news.flatMap((release) => release.items.map((item) => <li key={release.version + item}>{item}</li>))}</ul>
          <button onClick={onNewsSeen}>Entendi</button>
        </>
      )}
    </>
  );
}

export default UpdatePanel;
