// Regras da mesa, sem tela e sem Rust: endereços, níveis, cores e lugar no palco.
import type { Channel, ChannelFunction, Control, Device, DeviceLive, Kind, Line, Live, Rgb, Shortcut, Show, WheelSlot } from "./types";

export const clamp = (value: number, min = 0, max = 1): number => Math.max(min, Math.min(max, value));

const WHEEL: WheelSlot[] = [
  { name: "Branco", color: [255, 255, 255], value: 0 },
  { name: "Vermelho", color: [255, 53, 40], value: 20 },
  { name: "Azul", color: [47, 107, 255], value: 40 },
  { name: "Verde", color: [47, 208, 90], value: 60 },
  { name: "Amarelo", color: [255, 213, 46], value: 80 },
  { name: "Rosa", color: [255, 95, 180], value: 100 },
];

export const CHANNELS: Record<ChannelFunction, { label: string; make: () => Channel }> = {
  dimmer: { label: "Intensidade", make: () => ({ function: "dimmer" }) },
  red: { label: "Vermelho", make: () => ({ function: "red" }) },
  green: { label: "Verde", make: () => ({ function: "green" }) },
  blue: { label: "Azul", make: () => ({ function: "blue" }) },
  white: { label: "Branco", make: () => ({ function: "white" }) },
  amber: { label: "Âmbar", make: () => ({ function: "amber" }) },
  warm: { label: "Quente", make: () => ({ function: "warm" }) },
  cold: { label: "Frio", make: () => ({ function: "cold" }) },
  colorWheel: { label: "Cor do disco", make: () => ({ function: "colorWheel", slots: structuredClone(WHEEL) }) },
  pan: { label: "Horizontal", make: () => ({ function: "pan", inverted: false }) },
  panFine: { label: "Horizontal fino", make: () => ({ function: "panFine" }) },
  tilt: { label: "Vertical", make: () => ({ function: "tilt", inverted: false }) },
  tiltFine: { label: "Vertical fino", make: () => ({ function: "tiltFine" }) },
  strobe: { label: "Strobo", make: () => ({ function: "strobe", open: 0, from: 10, to: 255 }) },
  smoke: { label: "Fumaça", make: () => ({ function: "smoke" }) },
  fixed: { label: "Valor fixo", make: () => ({ function: "fixed", value: 0 }) },
};

const shutter: Channel = { function: "strobe", open: 255, from: 10, to: 240 };
const list = (...functions: ChannelFunction[]): Channel[] => functions.map((f) => CHANNELS[f].make());

export const KINDS: Record<Kind, { name: string; plural: string; prefix: string; channels: () => Channel[] }> = {
  par: { name: "Par LED", plural: "Pars", prefix: "P", channels: () => list("dimmer", "red", "green", "blue", "white", "strobe", "fixed") },
  bar: { name: "Barra de LED", plural: "Barras", prefix: "L", channels: () => list("dimmer", "red", "green", "blue", "strobe") },
  spot: { name: "Canhão", plural: "Canhões", prefix: "C", channels: () => list("warm", "cold") },
  beam: { name: "Beam", plural: "Beams", prefix: "B", channels: () => [...list("pan", "tilt", "colorWheel", "fixed", "dimmer"), { ...shutter }, ...list("fixed")] },
  moving: { name: "Moving head", plural: "Movings", prefix: "M", channels: () => [...list("pan", "tilt", "dimmer", "red", "green", "blue"), { ...shutter }] },
  strobe: { name: "Strobo", plural: "Strobos", prefix: "S", channels: () => list("dimmer", "strobe") },
  smoke: { name: "Fumaça", plural: "Fumaça", prefix: "F", channels: () => list("smoke") },
  other: { name: "Outro", plural: "Outros", prefix: "X", channels: () => list("dimmer") },
};

const has = (device: Device, ...functions: ChannelFunction[]): boolean =>
  functions.every((f) => device.channels.some((c) => c.function === f));

export const can = {
  color: (d: Device) => has(d, "red", "green", "blue"),
  temperature: (d: Device) => has(d, "warm", "cold"),
  wheel: (d: Device) => has(d, "colorWheel"),
  move: (d: Device) => has(d, "pan") || has(d, "tilt"),
  strobe: (d: Device) => has(d, "strobe"),
  smoke: (d: Device) => has(d, "smoke"),
};
export type Ability = keyof typeof can;

export const levelHasEffect = (channels: Channel[]): boolean =>
  channels.some((c) => ["dimmer", "red", "green", "blue", "white", "warm", "cold", "smoke"].includes(c.function));

export const wheelSlots = (device: Device): WheelSlot[] => {
  const channel = device.channels.find((c) => c.function === "colorWheel");
  return channel?.function === "colorWheel" ? channel.slots : [];
};

// ---- Endereços ----

export function addressProblem(devices: Device[], output: number, address: number, size: number, ignore?: string): string {
  if (size < 1) return "Inclua pelo menos um canal.";
  if (!Number.isInteger(address) || address < 1) return "O endereço vai de 1 a 512.";
  if (address + size - 1 > 512) return "Passa do canal 512. Use a outra saída ou um endereço menor.";
  const other = devices.find(
    (d) => d.id !== ignore && d.output === output && address < d.address + d.channels.length && d.address < address + size,
  );
  return other ? `Já usado por ${other.label} (canais ${other.address} a ${other.address + other.channels.length - 1}).` : "";
}

export function freeAddress(devices: Device[], output: number, size: number): number | null {
  for (let address = 1; address + size <= 513; address++) {
    if (!addressProblem(devices, output, address, size)) return address;
  }
  return null;
}

export function nextNumber(devices: Device[], prefix: string): number {
  const used = devices
    .filter((d) => d.label.startsWith(prefix) && /^\d+$/.test(d.label.slice(prefix.length)))
    .map((d) => Number(d.label.slice(prefix.length)));
  return 1 + Math.max(0, ...used);
}

// ---- Níveis ----

export const NEW_LIVE: DeviceLive = { level: 0, color: [255, 255, 255], temperature: 0.5, wheel: 0, pan: 0.5, tilt: 0.5, strobe: 0 };
export const liveOf = (live: Live, id: string): DeviceLive => live.devices[id] ?? NEW_LIVE;

export const membersOf = (show: Show, group: Control | Shortcut): string[] =>
  "all" in group && group.all ? show.devices.filter((d) => !can.smoke(d)).map((d) => d.id) : group.devices;

// Cada fader guarda a própria posição. Em um dispositivo de vários controles, vale o mais alto.
export function moveControl(show: Show, live: Live, control: Control, target: number): void {
  live.controls[control.id] = clamp(target);
  for (const id of control.devices) {
    const levels = show.controls.filter((c) => c.devices.includes(id)).map((c) => live.controls[c.id] ?? 0);
    live.devices[id] = { ...liveOf(live, id), level: Math.max(...levels) };
  }
}

// Mesma regra do mixer em Rust.
export function visibleLevel(device: Device, live: Live, held: string[], identify: string | null): number {
  if (live.blackout) return 0;
  const { level } = liveOf(live, device.id);
  if (can.smoke(device)) return held.includes(device.id) ? level : 0;
  if (identify) return identify === device.id ? 1 : 0;
  return (held.includes(device.id) ? 1 : level) * live.master;
}

// ---- Cores ----

export const blend = (a: Rgb, b: Rgb, amount: number): Rgb => a.map((v, i) => Math.round(v + (b[i] - v) * amount)) as Rgb;
export const css = (color: Rgb): string => `rgb(${color.join(",")})`;

// x vai pelas cores, y vai da cor cheia (0) ao branco (1).
export function paletteColor(x: number, y: number): Rgb {
  const channel = (n: number) => {
    const k = (n + x * 12) % 12;
    const full = 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * (1 - (1 - full) * (1 - y)));
  };
  return [channel(0), channel(8), channel(4)];
}

export function palettePoint([r, g, b]: Rgb): [number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const range = max - min;
  if (max === 0 || range === 0) return [0, 1];
  const sixth = max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return [sixth / 6, min / max];
}

const WARM: Rgb = [255, 180, 92];
const NEUTRAL: Rgb = [255, 243, 223];
const COLD: Rgb = [185, 217, 255];

export function visibleColor(device: Device, state: DeviceLive): Rgb {
  if (can.color(device)) return state.color;
  if (can.temperature(device)) {
    const t = state.temperature;
    return t < 0.5 ? blend(WARM, NEUTRAL, t * 2) : blend(NEUTRAL, COLD, t * 2 - 1);
  }
  return wheelSlots(device)[state.wheel]?.color ?? [215, 220, 223];
}

// ---- Palco ----

export function place(device: Device, lines: Line[]): [number, number] {
  const line = lines.find((l) => l.id === device.line);
  return line ? [line.x1 + (line.x2 - line.x1) * device.u, line.y1 + (line.y2 - line.y1) * device.u] : [device.x, device.y];
}

export function spread(devices: Device[], line: string): void {
  const onLine = devices.filter((d) => d.line === line).sort((a, b) => a.u - b.u);
  onLine.forEach((d, i) => (d.u = (i + 0.5) / onLine.length));
}

export function moveToLine(show: Show, device: Device, line: string | null): void {
  [device.x, device.y] = place(device, show.lines);
  device.line = line;
  device.u = 0.99;
}

// Linha a menos de 24 px do ponto, com o palco medindo width x height.
export function nearLine(lines: Line[], x: number, y: number, width: number, height: number): { line: Line; u: number } | null {
  let best: { line: Line; u: number; distance: number } | null = null;
  const px = (v: number) => (v * width) / 100;
  const py = (v: number) => (v * height) / 100;
  for (const line of lines) {
    const dx = px(line.x2 - line.x1);
    const dy = py(line.y2 - line.y1);
    const u = clamp((px(x - line.x1) * dx + py(y - line.y1) * dy) / (dx * dx + dy * dy || 1));
    const distance = Math.hypot(px(line.x1 - x) + dx * u, py(line.y1 - y) + dy * u);
    if (distance < 24 && (!best || distance < best.distance)) best = { line, u, distance };
  }
  return best;
}

export function removeDevices(show: Show, ids: string[]): void {
  show.devices = show.devices.filter((d) => !ids.includes(d.id));
  for (const group of [...show.controls, ...show.shortcuts]) group.devices = group.devices.filter((id) => !ids.includes(id));
  for (const position of show.positions) for (const id of ids) delete position.values[id];
  for (const scene of show.scenes) for (const id of ids) delete scene.devices[id];
}
