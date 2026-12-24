import { useEffect, useState, type JSX } from "react";
import { newId } from "../lib/example";
import { CHANNELS, KINDS, addressProblem, can, clamp, css, freeAddress, levelHasEffect, moveToLine, nextNumber, place, removeDevices, spread } from "../lib/rules";
import { ask, change, edit, groupOf, loadExample, newControl, newDraft, newShortcut, open, select, setLive, toggle, update, useStore } from "../lib/store";
import { takePhoto } from "../lib/scenes";
import type { Channel, Control, Device, Kind, Line, Scene, Shortcut, Show } from "../lib/types";
import ChannelList from "./ChannelList";
import HoldButton from "./HoldButton";
import Icon from "./Icon";
import ShortcutIcon, { SHORTCUT_ICONS } from "./ShortcutIcon";
import { FadeField } from "./Scenes";
import { NumberField, SelectField, TextField } from "./fields";

const OUTPUTS: [string, string][] = [["1", "Saída 1 (XLR 0)"], ["2", "Saída 2 (XLR 1)"]];
const places = (lines: Line[]): [string, string][] => [["", "Livre no palco"], ...lines.map((l) => [l.id, `Linha ${l.name}`] as [string, string])];
const Done = () => <button onClick={() => open(null)}>Pronto</button>;

function AddDevice(): JSX.Element | null {
  const { draft, show } = useStore();
  if (!draft) return null;
  const size = draft.channels.length;
  const problem = addressProblem(show.devices, draft.output, draft.address, size * draft.count);
  const set = (patch: Partial<typeof draft>) => update({ draft: { ...draft, ...patch } });
  const refit = (patch: Partial<typeof draft>) => {
    const next = { ...draft, ...patch };
    set({ ...patch, address: freeAddress(show.devices, next.output, next.channels.length * next.count) ?? next.address });
  };

  function add(): void {
    if (!draft || problem) return;
    const first = nextNumber(show.devices, draft.label);
    const ids: string[] = [];
    edit((s) => {
      for (let i = 0; i < draft.count; i++) {
        const id = newId();
        ids.push(id);
        s.devices.push({
          id,
          kind: draft.kind,
          label: `${draft.label}${first + i}`,
          output: draft.output,
          address: draft.address + i * size,
          channels: structuredClone(draft.channels),
          line: draft.line,
          u: 0.99,
          x: draft.count > 1 ? 6 + 88 * (((i % 10) + 0.5) / Math.min(10, draft.count)) : 50,
          y: 58 + ((Math.floor(i / 10) * 13) % 36),
        });
      }
      if (draft.line) spread(s.devices, draft.line);
      if (draft.control) {
        const name = KINDS[draft.kind].plural;
        const existing = s.controls.find((c) => c.name === name && !c.master);
        if (existing) existing.devices.push(...ids);
        else s.controls.push({ id: newId(), name, devices: ids, fixed: false, master: false });
      }
    });
    select(ids);
    open(ids.length > 1 ? { kind: "multi" } : { kind: "device", id: ids[0] });
  }

  return (
    <>
      <h2>Novo dispositivo</h2>
      <div className="wrap">
        {Object.entries(KINDS).map(([kind, { name }]) => (
          <button key={kind} aria-pressed={draft.kind === kind} onClick={() => update({ draft: newDraft(kind as Kind) })}>{name}</button>
        ))}
      </div>
      <div className="two">
        <TextField label="Etiqueta" value={draft.label} max={4} undoable={false} onChange={(label) => set({ label })} />
        <NumberField label="Quantidade" value={draft.count} min={1} max={50} undoable={false} onChange={(count) => refit({ count })} />
      </div>
      <SelectField label="Onde colocar" value={draft.line ?? ""} options={places(show.lines)} onChange={(line) => set({ line: line || null })} />
      <div className="two">
        <SelectField label="Saída DMX" value={String(draft.output)} options={OUTPUTS} onChange={(v) => refit({ output: Number(v) })} />
        <NumberField label="Endereço inicial" value={draft.address} min={1} max={512} undoable={false} onChange={(address) => set({ address })} />
      </div>
      <small>{`Ocupa ${draft.address} a ${draft.address + size * draft.count - 1}${draft.count > 1 ? `, ${size} canais cada` : ""}`}</small>
      {problem && <div className="err" role="alert">{problem}</div>}
      {!levelHasEffect(draft.channels) && <div className="err">A intensidade não terá efeito: nenhum canal de luz ou fumaça.</div>}
      <ChannelList
        address={draft.address} channels={draft.channels} undoable={false}
        onChange={(channels) => set({ channels })}
        onTweak={(channels) => set({ channels })}
        onRemove={(i) => set({ channels: draft.channels.filter((_, j) => j !== i) })}
      />
      <label className="ck">
        <input type="checkbox" checked={draft.control} onChange={(e) => set({ control: e.target.checked })} />
        Criar um controle na mesa
      </label>
      <button className="pri" disabled={!!problem} onClick={add}>Adicionar</button>
      <button onClick={() => open(null)}>Cancelar</button>
    </>
  );
}

function DevicePanel({ device }: { device: Device }): JSX.Element {
  const { show } = useStore();
  const [problem, setProblem] = useState("");
  useEffect(() => setProblem(""), [device]);
  const set = (s: Show, patch: Partial<Device>) => Object.assign(s.devices.find((d) => d.id === device.id) ?? {}, patch);

  function setChannels(channels: Channel[], apply = edit): void {
    const wrong = addressProblem(show.devices, device.output, device.address, channels.length, device.id);
    if (wrong) return setProblem(`Não coube mais um canal. ${wrong}`);
    apply((s) => void set(s, { channels }));
  }

  function setOutput(output: number): void {
    const others = show.devices.filter((d) => d.id !== device.id);
    const address = freeAddress(others, output, device.channels.length);
    if (address) edit((s) => void set(s, { output, address }));
    else setProblem("Não há espaço livre nesta saída.");
  }

  function duplicate(): void {
    const address = freeAddress(show.devices, device.output, device.channels.length);
    if (!address) return setProblem("Não há espaço livre nesta saída.");
    const prefix = device.label.replace(/\d+$/, "") || "X";
    const [x, y] = place(device, show.lines);
    const copy: Device = {
      ...structuredClone(device), id: newId(), address,
      label: prefix + nextNumber(show.devices, prefix),
      x: clamp(x + 5, 3, 97), y: clamp(y + 6, 6, 94), u: clamp(device.u + 0.06),
    };
    edit((s) => void s.devices.push(copy));
    open({ kind: "device", id: copy.id });
  }

  return (
    <>
      <h2>{`${KINDS[device.kind].name} ${device.label}`}</h2>
      {!can.smoke(device) && <HoldButton name="identify" ids={[]} identify={device.id}>Segure para acender e identificar</HoldButton>}
      <TextField label="Etiqueta" value={device.label} max={5} onChange={(label) => change((s) => void set(s, { label }))} />
      <SelectField
        label="Onde fica" value={device.line ?? ""} options={places(show.lines)}
        onChange={(line) =>
          edit((s) => {
            const target = s.devices.find((d) => d.id === device.id);
            if (target) moveToLine(s, target, line || null);
            if (line) spread(s.devices, line);
          })
        }
      />
      <div className="two">
        <SelectField label="Saída DMX" value={String(device.output)} options={OUTPUTS} onChange={(v) => setOutput(Number(v))} />
        <NumberField
          label="Endereço inicial" value={device.address} min={1} max={512}
          check={(address) => addressProblem(show.devices, device.output, address, device.channels.length, device.id)}
          onChange={(address) => change((s) => void set(s, { address }))}
        />
      </div>
      <small>{`Ocupa ${device.address} a ${device.address + device.channels.length - 1}`}</small>
      {problem && <div className="err" role="alert">{problem}</div>}
      {!levelHasEffect(device.channels) && <div className="err">A intensidade não terá efeito: nenhum canal de luz ou fumaça.</div>}
      <ChannelList
        address={device.address} channels={device.channels} undoable
        onChange={(channels) => setChannels(channels)}
        onTweak={(channels) => setChannels(channels, change)}
        onRemove={(i) =>
          device.channels.length === 1
            ? setProblem("O dispositivo precisa de pelo menos um canal.")
            : ask(
                `Excluir o canal ${device.address + i}?`,
                `${CHANNELS[device.channels[i].function].label} sai de ${device.label}, e os canais seguintes mudam de número.`,
                () => setChannels(device.channels.filter((_, j) => j !== i)),
              )
        }
      />
      <div className="two">
        <button onClick={duplicate}>Duplicar</button>
        <button className="del" onClick={() => askRemove(show, [device.id])}>Excluir</button>
      </div>
      <Done />
    </>
  );
}

function askRemove(show: Show, ids: string[]): void {
  const many = ids.length > 1;
  const used = [...show.controls, ...show.shortcuts].some((g) => g.devices.some((id) => ids.includes(id)));
  const label = show.devices.find((d) => d.id === ids[0])?.label;
  ask(
    many ? `Excluir ${ids.length} dispositivos?` : `Excluir ${label}?`,
    used ? `Também ${many ? "saem" : "sai"} dos controles e atalhos em que ${many ? "estão" : "está"}.` : "O endereço DMX fica livre.",
    () => {
      edit((s) => removeDevices(s, ids));
      open(null);
    },
  );
}

function MultiPanel(): JSX.Element {
  const { selected, show } = useStore();
  return (
    <>
      <h2>{`${selected.length} selecionados`}</h2>
      <button onClick={() => newControl(false)}>Criar controle</button>
      <button onClick={newShortcut}>Criar atalho</button>
      <SelectField
        label="Colocar em" value="?" options={[["?", "Escolha"], ...places(show.lines)]}
        onChange={(line) =>
          line !== "?" &&
          edit((s) => {
            s.devices.filter((d) => selected.includes(d.id)).forEach((d) => moveToLine(s, d, line || null));
            if (line) spread(s.devices, line);
          })
        }
      />
      <button className="del" onClick={() => askRemove(show, selected)}>Excluir</button>
      <Done />
    </>
  );
}

function LinePanel({ line }: { line: Line }): JSX.Element {
  const { show } = useStore();
  function duplicate(): void {
    const shift = Math.max(line.y1, line.y2) > 80 ? -15 : 15;
    const copy = { ...line, id: newId(), name: `Linha ${show.lines.length + 1}`, y1: clamp(line.y1 + shift, 4, 96), y2: clamp(line.y2 + shift, 4, 96) };
    edit((s) => void s.lines.push(copy));
    open({ kind: "line", id: copy.id });
  }
  return (
    <>
      <h2>Linha</h2>
      <TextField label="Nome" value={line.name} max={20} onChange={(name) => change((s) => void Object.assign(s.lines.find((l) => l.id === line.id) ?? {}, { name }))} />
      <small>Arraste a linha para mover e as pontas para girar ou mudar o tamanho. Os dispositivos vão junto.</small>
      <button onClick={() => edit((s) => spread(s.devices, line.id))}>Distribuir por igual</button>
      <div className="two">
        <button onClick={duplicate}>Duplicar</button>
        <button
          className="del"
          onClick={() =>
            ask(`Excluir a linha "${line.name}"?`, "Os dispositivos continuam no palco.", () => {
              edit((s) => {
                s.devices.filter((d) => d.line === line.id).forEach((d) => moveToLine(s, d, null));
                s.lines = s.lines.filter((l) => l.id !== line.id);
              });
              open(null);
            })
          }
        >
          Excluir
        </button>
      </div>
      <small>Ao excluir, os dispositivos continuam no palco.</small>
      <Done />
    </>
  );
}

function Members(): JSX.Element {
  const { show, selected } = useStore();
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <span style={{ fontSize: 14 }}>Dispositivos incluídos</span>
      <small>Toque no palco para incluir ou tirar</small>
      <div className="mem">
        {show.devices.map((d) => <button key={d.id} aria-pressed={selected.includes(d.id)} onClick={() => toggle(d.id)}>{d.label}</button>)}
        {!show.devices.length && <small>Nenhum dispositivo no palco ainda.</small>}
      </div>
    </div>
  );
}

function step<T extends { id: string }>(list: T[], id: string, by: 1 | -1, same: (item: T) => boolean): void {
  const group = list.filter(same);
  const target = group[group.findIndex((item) => item.id === id) + by];
  if (!target) return;
  const [moved] = list.splice(list.findIndex((item) => item.id === id), 1);
  list.splice(list.findIndex((item) => item.id === target.id) + (by > 0 ? 1 : 0), 0, moved);
}

function ShortcutPanel({ shortcut }: { shortcut: Shortcut }): JSX.Element {
  const move = (by: 1 | -1) => edit((s) => step(s.shortcuts, shortcut.id, by, () => true));
  const setIcon = (icon: Shortcut["icon"]) =>
    icon !== (shortcut.icon ?? null) && edit((s) => void Object.assign(s.shortcuts.find((g) => g.id === shortcut.id) ?? {}, { icon }));
  return (
    <>
      <h2>Atalho de seleção</h2>
      <TextField label="Nome" value={shortcut.name} max={16} onChange={(name) => change((s) => void Object.assign(s.shortcuts.find((g) => g.id === shortcut.id) ?? {}, { name }))} />
      <span id="iconLabel">Ícone</span>
      <div className="icons" role="group" aria-labelledby="iconLabel">
        <button title="Sem ícone" aria-label="Sem ícone" aria-pressed={!shortcut.icon} onClick={() => setIcon(null)}><Icon name="none" /></button>
        {SHORTCUT_ICONS.map(([icon, label]) => (
          <button key={icon} title={label} aria-label={`Ícone ${label}`} aria-pressed={shortcut.icon === icon} onClick={() => setIcon(icon)}>
            <ShortcutIcon name={icon} />
          </button>
        ))}
      </div>
      {shortcut.all ? <small>Seleciona todas as luzes, inclusive as que você adicionar depois.</small> : <Members />}
      <div className="two">
        <button onClick={() => move(-1)}>Para a esquerda</button>
        <button onClick={() => move(1)}>Para a direita</button>
      </div>
      {!shortcut.all && (
        <button
          className="del"
          onClick={() =>
            ask(`Excluir o atalho "${shortcut.name}"?`, "Os dispositivos continuam no palco.", () => {
              edit((s) => void (s.shortcuts = s.shortcuts.filter((g) => g.id !== shortcut.id)));
              open(null);
            })
          }
        >
          Excluir atalho
        </button>
      )}
      <Done />
    </>
  );
}

function ScenePanel({ scene }: { scene: Scene }): JSX.Element {
  const { show, live } = useStore();
  const set = (s: Show, patch: Partial<Scene>) => Object.assign(s.scenes.find((o) => o.id === scene.id) ?? {}, patch);
  const move = (by: 1 | -1) => edit((s) => step(s.scenes, scene.id, by, () => true));
  return (
    <>
      <h2>Cena</h2>
      <TextField label="Nome" value={scene.name} max={16} onChange={(name) => change((s) => void set(s, { name }))} />
      <FadeField value={scene.fade} onChange={(fade) => edit((s) => void set(s, { fade }))} />
      <button
        onClick={() =>
          ask(`Regravar a cena "${scene.name}"?`, "A luz guardada nela é trocada pela que está no palco agora.", () => {
            edit((s) => void set(s, takePhoto(show, live)));
            update({ scene: scene.id });
          }, "Regravar")
        }
      >
        Regravar com o palco de agora
      </button>
      <div className="two">
        <button onClick={() => move(-1)}>Para a esquerda</button>
        <button onClick={() => move(1)}>Para a direita</button>
      </div>
      <button
        className="del"
        onClick={() =>
          ask(`Excluir a cena "${scene.name}"?`, "As luzes não mudam.", () => {
            edit((s) => void (s.scenes = s.scenes.filter((o) => o.id !== scene.id)));
            open(null);
          })
        }
      >
        Excluir cena
      </button>
      <Done />
    </>
  );
}

function ControlPanel({ control }: { control: Control }): JSX.Element {
  const set = (s: Show, patch: Partial<Control>) => Object.assign(s.controls.find((c) => c.id === control.id) ?? {}, patch);
  const move = (by: 1 | -1) => edit((s) => step(s.controls, control.id, by, (c) => c.fixed === control.fixed));
  // Sem nenhum Geral na tela, as luzes não podem ficar limitadas por ele.
  const freeMaster = (s: Show) => {
    if (!s.controls.some((c) => c.master)) setLive((live) => void (live.master = 1));
  };
  function duplicate(): void {
    const copy = { ...structuredClone(control), id: newId(), name: `${control.name} cópia`.slice(0, 24) };
    edit((s) => void s.controls.push(copy));
    open({ kind: "control", id: copy.id });
  }
  return (
    <>
      <h2>Controle</h2>
      <TextField label="Nome" value={control.name} max={24} onChange={(name) => change((s) => void set(s, { name }))} />
      <div className="two">
        <SelectField
          label="Controla" value={control.master ? "1" : ""} options={[["", "Dispositivos"], ["1", "Geral"]]}
          onChange={(v) => {
            edit((s) => {
              set(s, { master: !!v, devices: [], ...(v && control.name === "Novo controle" ? { name: "Geral" } : {}) });
              freeMaster(s);
            });
            open({ kind: "control", id: control.id });
          }}
        />
        <SelectField
          label="Onde fica" value={control.fixed ? "1" : ""} options={[["", "Na mesa"], ["1", "Fixo à direita"]]}
          onChange={(v) => edit((s) => void set(s, { fixed: !!v }))}
        />
      </div>
      {control.master ? <small>Limita a intensidade de todas as luzes.</small> : <Members />}
      <div className="two">
        <button onClick={() => move(-1)}>Para a esquerda</button>
        <button onClick={() => move(1)}>Para a direita</button>
        <button onClick={duplicate}>Duplicar</button>
        <button
          className="del"
          onClick={() =>
            ask(`Excluir o controle "${control.name}"?`, control.master ? "As luzes voltam ao nível normal." : "Os dispositivos continuam no palco.", () => {
              edit((s) => {
                s.controls = s.controls.filter((c) => c.id !== control.id);
                freeMaster(s);
              });
              open(null);
            })
          }
        >
          Excluir
        </button>
      </div>
      <Done />
    </>
  );
}

function Overview(): JSX.Element {
  const { show } = useStore();
  const untouched = !show.devices.length && !show.lines.length && show.controls.length < 2 && show.shortcuts.length < 2;
  return (
    <>
      <h2>Edição</h2>
      <span>Toque em um dispositivo, linha, atalho, cena ou controle para editar.</span>
      <small>Arraste no palco vazio para selecionar vários.</small>
      <hr />
      <SelectField
        label="A mesa mostra" value={show.view} options={[["controls", "Meus controles"], ["devices", "Um controle por dispositivo"]]}
        onChange={(view) => edit((s) => void (s.view = view as Show["view"]))}
      />
      {show.positions.length > 0 && (
        <>
          <hr />
          <h2>Posições salvas</h2>
          {show.positions.map((p) => (
            <div key={p.id} className="item">
              <TextField label={`Nome da posição ${p.name}`} hideLabel value={p.name} max={16} onChange={(name) => change((s) => void Object.assign(s.positions.find((o) => o.id === p.id) ?? {}, { name }))} />
              <button
                className="del" aria-label={`Excluir posição ${p.name}`}
                onClick={() => ask(`Excluir a posição "${p.name}"?`, "Os dispositivos não se movem.", () => edit((s) => void (s.positions = s.positions.filter((o) => o.id !== p.id))))}
              >
                Excluir
              </button>
            </div>
          ))}
        </>
      )}
      <hr />
      <h2>Cores salvas</h2>
      <small>Toque em uma cor para excluir.</small>
      <div id="sw">
        {show.colors.map((c, i) => (
          <button
            key={i} aria-label={`Excluir cor ${i + 1}`} style={{ background: css(c) }}
            onClick={() => ask("Excluir esta cor salva?", "As luzes não mudam.", () => edit((s) => void s.colors.splice(i, 1)))}
          />
        ))}
      </div>
      {untouched && (
        <>
          <hr />
          <button onClick={loadExample}>Carregar exemplo</button>
        </>
      )}
    </>
  );
}

function EditPanel(): JSX.Element {
  const { show, panel } = useStore();
  let content = <Overview />;
  if (panel?.kind === "add") content = <AddDevice />;
  else if (panel?.kind === "multi") content = <MultiPanel />;
  else if (panel?.kind === "device") {
    const device = show.devices.find((d) => d.id === panel.id);
    if (device) content = <DevicePanel key={device.id} device={device} />;
  } else if (panel?.kind === "line") {
    const line = show.lines.find((l) => l.id === panel.id);
    if (line) content = <LinePanel key={line.id} line={line} />;
  } else if (panel?.kind === "scene") {
    const scene = show.scenes.find((s) => s.id === panel.id);
    if (scene) content = <ScenePanel key={scene.id} scene={scene} />;
  } else if (panel) {
    const group = groupOf(show, panel);
    if (group) content = "all" in group ? <ShortcutPanel key={group.id} shortcut={group} /> : <ControlPanel key={group.id} control={group} />;
  }
  return <div id="ep">{content}</div>;
}

export default EditPanel;
