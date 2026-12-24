import { useState, type JSX } from "react";
import { api } from "../lib/api";
import { can } from "../lib/rules";
import { ask, change, update, useStore } from "../lib/store";
import type { SearchResult } from "../lib/types";
import HoldButton from "./HoldButton";
import { NumberField } from "./fields";

function ConnectionPage(): JSX.Element {
  const { link, show } = useStore();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [ip, setIp] = useState(show.connection.ip ?? "192.168.0.30");
  const [universes, setUniverses] = useState(show.connection.universes);

  async function run(label: string, work: () => Promise<void>): Promise<void> {
    setBusy(label);
    setProblem("");
    try {
      await work();
    } catch (error) {
      setProblem(String(error));
    }
    setBusy("");
  }
  const search = () => run("Procurando o Lumikit na rede...", async () => setResult(await api.search()));
  const connect = (target: string, ports: [number, number]) =>
    run("Conectando...", async () => {
      update({ link: await api.connect(target, ports) });
      change((s) => void (s.connection = { ip: target, universes: ports }));
      setResult(null);
    });
  const disconnect = () =>
    ask("Desconectar do Lumikit?", "As luzes controladas por este app vão se apagar.", () => {
      void run("Desconectando...", async () => {
        update({ link: await api.disconnect() });
        change((s) => void (s.connection.ip = null));
      });
    }, "Desconectar");

  const lights = show.devices.filter((d) => !can.smoke(d)).map((d) => d.id);
  const describe = {
    off: "",
    connected: "Lumikit conectado",
    unconfirmed: "Enviando, sem confirmação",
    lost: "O Lumikit parou de responder",
    failing: "O sinal não está saindo deste PC",
  }[link.state];

  return (
    <>
      <h2>Conexão com o Lumikit</h2>
      {link.state === "off" && !result && (
        <p>Ligue o Lumikit na tomada e o cabo de rede no PC. Feche o dot2 antes: os dois enviando juntos fazem a luz piscar.</p>
      )}
      {link.state !== "off" && (
        <div className="box">
          <div className="hd">
            <h3>{describe}</h3>
            <small>Reconecta sozinho ao abrir o app</small>
          </div>
          <div className={`path ${link.state === "connected" ? "ok" : link.state === "unconfirmed" ? "" : "bad"}`}>
            <span>Este PC</span>
            <hr />
            <span>Lumikit<small>{link.ip}</small></span>
          </div>
          {link.state === "unconfirmed" && <small>O app está enviando, mas este endereço ainda não respondeu. Se as luzes obedecem, está tudo certo.</small>}
          {link.state === "lost" && <small>Confira a energia e o cabo. O app continua enviando e volta sozinho.</small>}
          {link.state === "failing" && <small>{`Confira o cabo e a rede do PC. O Windows disse: ${link.message}`}</small>}
          <div className="act">
            {lights.length > 0 && <HoldButton name="test-all" className="pri" ids={lights}>Segure para acender tudo</HoldButton>}
            <button disabled={!!busy} onClick={disconnect}>Desconectar</button>
          </div>
        </div>
      )}
      {link.state === "off" && (
        <div className="act">
          <button className="pri" disabled={!!busy} onClick={() => void search()}>{result ? "Procurar de novo" : "Procurar Lumikit"}</button>
        </div>
      )}
      <div aria-live="polite">{busy && <small>{busy}</small>}{problem && <div className="err">{problem}</div>}</div>

      {link.state === "off" && result?.found.map((f) => (
        <div className="box" key={f.ip}>
          <div className="hd"><h3>{f.name || "Aparelho Art-Net"}</h3><small>{f.ip}</small></div>
          {f.reachable ? (
            <div className="act">
              <button
                className="pri" disabled={!!busy}
                onClick={() => void connect(f.ip, f.universes.length === 2 && f.universes[0] !== f.universes[1] ? [f.universes[0], f.universes[1]] : universes)}
              >
                Conectar
              </button>
            </div>
          ) : (
            <p>
              Ele está em outra rede. Na placa do cabo, este PC precisa do IP <b>{f.needs?.[0]}</b> com máscara <b>{f.needs?.[1]}</b>.
              Depois de mudar no Windows, procure de novo.
            </p>
          )}
        </div>
      ))}
      {link.state === "off" && result && !result.found.length && (
        <div className="box">
          <h3>{result.portInUse ? "Outro programa de luz está aberto" : "Nenhum Lumikit respondeu"}</h3>
          {result.portInUse ? (
            <p>Feche o dot2 ou outro programa que use Art-Net e procure de novo.</p>
          ) : (
            <>
              <ol>
                <li>Confira se a luz <b>Power</b> do Lumikit está acesa.</li>
                <li>Confira o cabo de rede dos dois lados.</li>
                <li>Se o Windows perguntou sobre o firewall, permita o acesso.</li>
                <li>Confira se o PC está na mesma rede do Lumikit. De fábrica ele usa 192.168.0.30.</li>
              </ol>
              <small>{`Endereços deste PC: ${result.addresses.join(", ") || "nenhuma rede ativa"}`}</small>
            </>
          )}
        </div>
      )}
      {link.state === "off" && (
        <details>
          <summary>Informar o endereço manualmente</summary>
          <div className="box">
            <label>Endereço IP do Lumikit<input value={ip} inputMode="decimal" autoComplete="off" onChange={(e) => setIp(e.target.value)} /></label>
            <div className="two">
              <NumberField label="Universo da saída 1" value={universes[0]} min={0} max={255} undoable={false} onChange={(v) => setUniverses([v, universes[1]])} />
              <NumberField label="Universo da saída 2" value={universes[1]} min={0} max={255} undoable={false} onChange={(v) => setUniverses([universes[0], v])} />
            </div>
            <button disabled={!!busy} onClick={() => void connect(ip.trim(), universes)}>Usar este endereço</button>
          </div>
        </details>
      )}
    </>
  );
}

export default ConnectionPage;
