import { KINDS, NEW_LIVE, freeAddress, nextNumber } from "./rules";
import type { DeviceLive, Kind, Live, Show } from "./types";

export const newId = (): string => crypto.randomUUID();

// Igual ao Show::default() do Rust, que é quem cria a montagem no primeiro uso.
export const emptyShow = (): Show => ({
  version: 1,
  devices: [],
  lines: [],
  shortcuts: [{ id: "todos", name: "Todos", devices: [], all: true }],
  controls: [{ id: "geral", name: "Geral", devices: [], fixed: true, master: true }],
  colors: [[255, 255, 255], [255, 0, 0], [255, 122, 0], [255, 230, 0], [0, 255, 0], [0, 255, 255], [0, 0, 255], [170, 0, 255], [255, 0, 150]],
  positions: [],
  connection: { ip: null, universes: [0, 1] },
  view: "controls",
});

// Palco parecido com o da igreja, para conhecer o app. Os endereços são inventados.
export function example(base: Show): { show: Show; live: Live } {
  const show: Show = { ...emptyShow(), connection: base.connection };
  const live: Live = { master: 1, blackout: false, devices: {}, controls: {} };
  const [back, high, middle, front] = ([["Fundo", 15], ["Alto", 36], ["Meio", 57], ["Frente", 84]] as const).map(([name, y]) => {
    const line = { id: newId(), name, x1: 4, y1: y, x2: 96, y2: y };
    show.lines.push(line);
    return line.id;
  });
  const put = (kind: Kind, count: number, line: string | null, state: Partial<DeviceLive>, x = 50, y = 50): string[] =>
    Array.from({ length: count }, (_, i) => {
      const { prefix, channels } = KINDS[kind];
      const id = newId();
      show.devices.push({
        id, kind, output: 1, channels: channels(), line, x, y,
        label: prefix + nextNumber(show.devices, prefix),
        address: freeAddress(show.devices, 1, channels().length) ?? 1,
        u: (i + 0.5) / count,
      });
      live.devices[id] = { ...NEW_LIVE, ...state };
      return id;
    });
  const beams = put("beam", 4, back, { level: 0.6, wheel: 2 });
  const low = put("par", 8, middle, { level: 0.7, color: [122, 0, 255] });
  const top = put("par", 8, high, { level: 0.7, color: [255, 0, 153] });
  const spots = put("spot", 4, front, { level: 0.5, temperature: 0.25 });
  const smoke = put("smoke", 1, null, { level: 0.4 }, 95, 71);

  const control = (name: string, devices: string[], level: number) => {
    const id = newId();
    show.controls.push({ id, name, devices, fixed: false, master: false });
    live.controls[id] = level;
  };
  control("Todos os pars", [...low, ...top], 0);
  control("Pars do alto", top, 0.7);
  control("Pars do meio", low, 0.7);
  control("Canhões", spots, 0.5);
  control("Beams", beams, 0.6);
  control("Fumaça", smoke, 0.4);
  const shortcut = (name: string, devices: string[]) => show.shortcuts.splice(-1, 0, { id: newId(), name, devices, all: false });
  shortcut("Pars", [...low, ...top]);
  shortcut("Canhões", spots);
  shortcut("Beams", beams);

  // Cada beam aponta de um lugar, então cada um tem o próprio valor.
  const position = (name: string, value: (i: number) => [number, number]) =>
    show.positions.push({ id: newId(), name, values: Object.fromEntries(beams.map((id, i) => [id, value(i)])) });
  position("Centro", (i) => [0.65 - i * 0.1, 0.5]);
  position("Plateia", () => [0.5, 0.85]);
  position("Teto", () => [0.5, 0.1]);
  position("Cruzado", (i) => [i < 2 ? 0.75 : 0.25, 0.4]);
  return { show, live };
}
