import { useState, type JSX } from "react";
import { blend, css, liveOf, visibleColor } from "../lib/rules";
import { applyScene, nextSceneName, recordScene } from "../lib/scenes";
import { get, open, update, useStore } from "../lib/store";
import type { Rgb, Scene } from "../lib/types";
import Icon from "./Icon";
import { SelectField } from "./fields";

const DOTS = 8;
const FADES: [string, string][] = [["0", "Na hora"], ["1", "1 segundo"], ["2", "2 segundos"], ["3", "3 segundos"], ["5", "5 segundos"], ["10", "10 segundos"]];

export function FadeField({ value, onChange }: { value: number; onChange: (value: number) => void }): JSX.Element {
  return <SelectField label="Transição" value={String(value)} options={FADES} onChange={(v) => onChange(Number(v))} />;
}

function Preview({ scene }: { scene: Scene }): JSX.Element {
  const lights = useStore().show.devices.filter((d) => scene.devices[d.id]);
  const count = Math.min(DOTS, lights.length);
  const dots = Array.from({ length: count }, (_, i) => lights[Math.floor((i * lights.length) / count)]);
  return (
    <span className="look" aria-hidden="true">
      {dots.map((d) => {
        const state = scene.devices[d.id];
        return <i key={d.id} style={{ background: css(blend([38, 41, 44] as Rgb, visibleColor(d, state), state.level)) }} />;
      })}
    </span>
  );
}

export function RecordScene(): JSX.Element {
  const { show, live } = useStore();
  const [name, setName] = useState(() => nextSceneName(show));
  const [fade, setFade] = useState(2);
  const dark = show.devices.every((d) => liveOf(live, d.id).level === 0);
  return (
    <form
      id="ep"
      onSubmit={(e) => {
        e.preventDefault();
        recordScene(name.trim() || nextSceneName(get().show), fade);
      }}
    >
      <h2>Gravar cena</h2>
      <small>Guarda o palco como está agora: intensidade, cor, movimento e faders.</small>
      <label>Nome<input value={name} maxLength={16} autoComplete="off" autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} /></label>
      <FadeField value={fade} onChange={setFade} />
      {dark && <small role="status">As luzes estão em 0: esta cena vai apagar o palco.</small>}
      <button className="pri">Gravar</button>
      <button type="button" onClick={() => update({ recording: false })}>Cancelar</button>
      <small>Geral, Blackout, Flash e fumaça não entram na cena.</small>
    </form>
  );
}

function Scenes(): JSX.Element | null {
  const { show, scene: active, editing, panel, recording } = useStore();
  if (!show.devices.length) return null;
  return (
    <section id="cSec" aria-label="Cenas">
      <div className="bar">
        <h2>Cenas</h2>
        <div id="scenes">
          {show.scenes.map((scene) => {
            const current = panel?.kind === "scene" && panel.id === scene.id;
            return (
              <button
                key={scene.id}
                aria-label={editing ? `Editar cena ${scene.name}` : `Cena ${scene.name}`}
                aria-pressed={editing ? current : active === scene.id}
                onClick={() => (editing ? open(current ? null : { kind: "scene", id: scene.id }) : applyScene(scene))}
              >
                <Preview scene={scene} />
                {scene.name}
                {scene.fade > 0 && <small>{scene.fade}s</small>}
              </button>
            );
          })}
          {!show.scenes.length && <small>Deixe a luz como quer e grave para usar depois.</small>}
        </div>
        {!editing && (
          <button className="tag" disabled={recording} onClick={() => update({ recording: true })}><Icon name="camera" />Gravar cena</button>
        )}
      </div>
    </section>
  );
}

export default Scenes;
