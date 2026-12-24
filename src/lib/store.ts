import { useSyncExternalStore } from "react";
import { api } from "./api";
import { emptyShow, example, newId } from "./example";
import { KINDS, can, clamp, freeAddress, liveOf, membersOf, moveControl, type Ability } from "./rules";
import type { Channel, Control, Device, DeviceLive, Initial, Kind, LinkStatus, Live, Shortcut, ShortcutIconName, Show } from "./types";

export type Panel =
  | { kind: "add" }
  | { kind: "multi" }
  | { kind: "device" | "line" | "shortcut" | "control" | "scene"; id: string };

export interface Draft {
  kind: Kind;
  label: string;
  count: number;
  output: number;
  address: number;
  channels: Channel[];
  line: string | null;
  control: boolean;
}

export interface Question {
  title: string;
  text: string;
  confirm: string;
  action: () => void;
}

export interface State {
  ready: boolean;
  show: Show;
  live: Live;
  link: LinkStatus;
  selected: string[];
  editing: boolean;
  panel: Panel | null;
  draft: Draft | null;
  hotLine: string | null;
  held: string[];
  identify: string | null;
  canUndo: boolean;
  question: Question | null;
  // Problema que a pessoa precisa saber, como não conseguir salvar.
  alert: string;
  // Última cena aplicada, até alguém mexer na luz.
  scene: string | null;
  recording: boolean;
  settings: "connection" | "backup" | "updates" | null;
  notice: string;
}

const initial = (): State => ({
  ready: false,
  show: emptyShow(),
  live: { devices: {}, controls: {}, master: 1, blackout: false },
  link: { state: "off" },
  selected: [],
  editing: false,
  panel: null,
  draft: null,
  hotLine: null,
  held: [],
  identify: null,
  canUndo: false,
  question: null,
  alert: "",
  scene: null,
  recording: false,
  settings: null,
  notice: "",
});

let state = initial();
let history: string[] = [];
const listeners = new Set<() => void>();

export const get = (): State => state;
export const useStore = (): State =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, get);

export function update(patch: Partial<State>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export function start(data: Initial): void {
  history = [];
  update({ ...initial(), ready: true, show: data.show, live: data.live, link: data.link, notice: data.notice ?? "", settings: data.notice ? "backup" : null });
}

// ---- Montagem ----

let saving: ReturnType<typeof setTimeout> | undefined;
function saveSoon(): void {
  clearTimeout(saving);
  saving = setTimeout(() => {
    api.saveShow(state.show).then(
      () => state.alert && update({ alert: "" }),
      (error) => update({ alert: String(error) }),
    );
  }, 150);
}

export function snap(): void {
  history.push(JSON.stringify(state.show));
  if (history.length > 60) history.shift();
  update({ canUndo: true });
}

// Muda sem criar um passo de desfazer: para arrastos, que chamam snap() uma vez no começo.
export function change(mutate: (show: Show) => void): void {
  const show = structuredClone(state.show);
  mutate(show);
  update({ show });
  saveSoon();
}

export function edit(mutate: (show: Show) => void): void {
  snap();
  change(mutate);
}

export function replaceShow(show: Show): void {
  update({ show });
  open(null);
  saveSoon();
}

export function undo(): void {
  const last = history.pop();
  if (!last) return;
  // Desfazer mexe na montagem, nunca na conexão que está em uso.
  replaceShow({ ...(JSON.parse(last) as Show), connection: state.show.connection });
  update({ canUndo: history.length > 0 });
}

// ---- Ao vivo ----

let sending = false;
export function writeLive(mutate: (live: Live) => void): void {
  const live: Live = { ...state.live, devices: { ...state.live.devices }, controls: { ...state.live.controls } };
  mutate(live);
  update({ live });
  if (sending) return;
  sending = true;
  // No máximo um envio por quadro, sempre com o valor mais novo. Um timer, porque a janela
  // minimizada não tem quadros e a transição de uma cena precisa chegar ao fim.
  setTimeout(() => {
    sending = false;
    void api.setLive(state.live);
  }, 16);
}

// Mudança feita pela pessoa: se mexer em alguma luz, a cena deixa de ser a atual.
export function setLive(mutate: (live: Live) => void): void {
  const before = state.live;
  writeLive(mutate);
  const { devices, controls } = state.live;
  const touched =
    Object.keys(devices).some((id) => devices[id] !== before.devices[id]) || Object.keys(controls).some((id) => controls[id] !== before.controls[id]);
  if (touched && state.scene) update({ scene: null });
}

export const selectedWith = (ability: Ability): Device[] =>
  state.show.devices.filter((d) => state.selected.includes(d.id) && can[ability](d));

export function setSelected(ability: Ability, patch: (device: Device, current: DeviceLive) => Partial<DeviceLive>): void {
  const devices = selectedWith(ability);
  setLive((live) => {
    for (const d of devices) {
      const current = liveOf(live, d.id);
      live.devices[d.id] = { ...current, ...patch(d, current) };
    }
  });
}

// Um fader da mesa: um controle ou um dispositivo sozinho.
export type Strip = { control: Control } | { device: Device };
export const stripId = (strip: Strip): string => ("control" in strip ? strip.control.id : strip.device.id);
export const stripMembers = (strip: Strip): string[] => ("control" in strip ? strip.control.devices : [strip.device.id]);
export const stripLevel = (strip: Strip): number =>
  "device" in strip ? liveOf(state.live, strip.device.id).level
  : strip.control.master ? state.live.master
  : (state.live.controls[strip.control.id] ?? 0);

export function moveStrips(targets: [Strip, number][]): void {
  setLive((live) => {
    for (const [strip, level] of targets) {
      if ("device" in strip) live.devices[strip.device.id] = { ...liveOf(live, strip.device.id), level: clamp(level) };
      else if (strip.control.master) live.master = clamp(level);
      else moveControl(state.show, live, strip.control, level);
    }
  });
}

// ---- Botões de segurar ----

const holding = new Map<string, { ids: string[]; identify: string | null }>();
let heartbeat: ReturnType<typeof setInterval> | undefined;

function sendHeld(): void {
  void api.hold(state.held, state.identify);
}

export function hold(key: string, ids: string[] | null, identify: string | null = null): void {
  if (ids) holding.set(key, { ids, identify });
  else if (!holding.delete(key)) return;
  const all = [...holding.values()];
  update({ held: [...new Set(all.flatMap((h) => h.ids))], identify: all.find((h) => h.identify)?.identify ?? null });
  sendHeld();
  clearInterval(heartbeat);
  if (holding.size) heartbeat = setInterval(sendHeld, 150);
}

export function releaseAll(): void {
  [...holding.keys()].forEach((key) => hold(key, null));
}

// ---- Seleção e edição ----

export const groupOf = (show: Show, panel: Panel | null): Control | Shortcut | undefined =>
  panel?.kind === "control" ? show.controls.find((c) => c.id === panel.id)
  : panel?.kind === "shortcut" ? show.shortcuts.find((s) => s.id === panel.id)
  : undefined;

// Editando um controle ou atalho, tocar no palco inclui ou tira dispositivos dele.
export function pickingMembers(): boolean {
  const group = state.editing ? groupOf(state.show, state.panel) : undefined;
  return !!group && !("all" in group ? group.all : group.master);
}

export function open(panel: Panel | null): void {
  const { show, selected } = state;
  const group = groupOf(show, panel);
  const next =
    group ? membersOf(show, group)
    : panel?.kind === "device" ? [panel.id]
    : panel?.kind === "line" ? show.devices.filter((d) => d.line === panel.id).map((d) => d.id)
    : panel?.kind === "multi" ? selected
    : [];
  update({ panel, selected: next, draft: panel?.kind === "add" ? state.draft : null, hotLine: null });
}

export function select(ids: string[]): void {
  update({ selected: [...new Set(ids)] });
}

export function toggle(id: string): void {
  const { selected } = state;
  const next = selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id];
  if (pickingMembers()) setMembers(next);
  else select(next);
}

export function setMembers(ids: string[]): void {
  const { panel } = state;
  edit((show) => {
    const group = groupOf(show, panel);
    if (group) group.devices = [...new Set(ids)];
  });
  select(ids);
}

export function newDraft(kind: Kind): Draft {
  const { show, draft } = state;
  const channels = KINDS[kind].channels();
  const output = draft?.output ?? 1;
  return {
    kind,
    label: KINDS[kind].prefix,
    count: 1,
    output,
    channels,
    address: freeAddress(show.devices, output, channels.length) ?? 1,
    line: draft ? draft.line : (show.lines[0]?.id ?? null),
    control: draft?.control ?? true,
  };
}

export function startAdding(): void {
  update({ editing: true, recording: false, draft: newDraft("par") });
  open({ kind: "add" });
}

export function setEditing(editing: boolean): void {
  if (!editing) {
    api.makeCopy(state.show, "Ao concluir a edição").catch((error) => update({ alert: String(error) }));
  }
  update({ editing, recording: false });
  open(null);
}

const onlyKind = (ids: string[]): Kind | null => {
  const kinds = new Set(state.show.devices.filter((d) => ids.includes(d.id)).map((d) => d.kind));
  return kinds.size === 1 ? [...kinds][0] : null;
};

const nameFor = (ids: string[], fallback: string): string => {
  const kind = onlyKind(ids);
  return kind ? KINDS[kind].plural : fallback;
};

const iconFor = (ids: string[]): ShortcutIconName | null => {
  const kind = onlyKind(ids);
  return kind === "other" ? null : kind;
};

// Fora de outro painel, o novo grupo já nasce com o que está selecionado.
const startingMembers = (): string[] => (state.panel && state.panel.kind !== "multi" ? [] : state.selected);

export function newControl(fixed: boolean): void {
  const devices = startingMembers();
  const control: Control = { id: newId(), name: nameFor(devices, "Novo controle"), devices, fixed, master: false };
  edit((show) => void show.controls.push(control));
  open({ kind: "control", id: control.id });
}

export function newShortcut(): void {
  const devices = startingMembers();
  const shortcut: Shortcut = { id: newId(), name: nameFor(devices, "Novo atalho"), devices, all: false, icon: iconFor(devices) };
  edit((show) => void show.shortcuts.push(shortcut));
  open({ kind: "shortcut", id: shortcut.id });
}

export function newLine(): void {
  const y = [20, 50, 80, 35, 65].find((v) => !state.show.lines.some((l) => Math.abs((l.y1 + l.y2) / 2 - v) < 8)) ?? 50;
  const line = { id: newId(), name: `Linha ${state.show.lines.length + 1}`, x1: 6, y1: y, x2: 94, y2: y };
  edit((show) => void show.lines.push(line));
  open({ kind: "line", id: line.id });
}

export function loadExample(): void {
  const { show, live } = example(state.show);
  snap();
  replaceShow(show);
  setLive((current) => Object.assign(current, live));
  if (!state.editing) select(show.controls[3].devices.slice(0, 4));
}

export const ask = (title: string, text: string, action: () => void, confirm = "Excluir"): void =>
  update({ question: { title, text, action, confirm } });
