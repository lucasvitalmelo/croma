export type UpdateStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "available"; version: string; notes: string }
  | { state: "not-available" }
  | { state: "downloading"; percent: number }
  | { state: "downloaded"; version: string; notes: string }
  | { state: "error"; message: string };

export type Kind = "par" | "bar" | "spot" | "beam" | "moving" | "strobe" | "smoke" | "other";
export type Rgb = [number, number, number];

export interface WheelSlot {
  name: string;
  color: Rgb;
  value: number;
}

export type Channel =
  | { function: "dimmer" | "red" | "green" | "blue" | "white" | "amber" | "warm" | "cold" | "panFine" | "tiltFine" | "smoke" }
  | { function: "colorWheel"; slots: WheelSlot[] }
  | { function: "pan" | "tilt"; inverted: boolean }
  | { function: "strobe"; open: number; from: number; to: number }
  | { function: "fixed"; value: number };

export type ChannelFunction = Channel["function"];

export interface Device {
  id: string;
  kind: Kind;
  label: string;
  output: number;
  address: number;
  channels: Channel[];
  // Lugar no palco, em porcentagem.
  x: number;
  y: number;
  line: string | null;
  // Lugar ao longo da linha, de 0 a 1.
  u: number;
}

export interface Line {
  id: string;
  name: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type ShortcutIconName = Exclude<Kind, "other"> | "all" | "star" | "mic" | "music" | "people" | "sun";

export interface Shortcut {
  id: string;
  name: string;
  devices: string[];
  all: boolean;
  icon: ShortcutIconName | null;
}

export interface Control {
  id: string;
  name: string;
  devices: string[];
  fixed: boolean;
  master: boolean;
}

export interface Position {
  id: string;
  name: string;
  values: Record<string, [number, number]>;
}

// Foto do palco todo: o estado de cada luz e a posição de cada fader.
export interface Scene {
  id: string;
  name: string;
  // Transição, em segundos.
  fade: number;
  devices: Record<string, DeviceLive>;
  controls: Record<string, number>;
}

export interface Connection {
  ip: string | null;
  universes: [number, number];
}

// A montagem: vai para o arquivo de backup e para o desfazer.
export interface Show {
  version: number;
  devices: Device[];
  lines: Line[];
  shortcuts: Shortcut[];
  controls: Control[];
  colors: Rgb[];
  positions: Position[];
  scenes: Scene[];
  connection: Connection;
  view: "controls" | "devices";
}

export interface DeviceLive {
  level: number;
  color: Rgb;
  temperature: number;
  wheel: number;
  pan: number;
  tilt: number;
  strobe: number;
}

// O que muda durante o uso. Não vai para o backup.
export interface Live {
  devices: Record<string, DeviceLive>;
  // Posição do fader de cada controle, pelo id.
  controls: Record<string, number>;
  master: number;
  blackout: boolean;
}

export type LinkStatus =
  | { state: "off" }
  | { state: "unconfirmed" | "connected" | "lost"; ip: string }
  | { state: "failing"; ip: string; message: string };

export interface Found {
  ip: string;
  name: string;
  universes: number[];
  reachable: boolean;
  needs: [string, string] | null;
}

export interface SearchResult {
  found: Found[];
  portInUse: boolean;
  addresses: string[];
}

export interface CopyInfo {
  id: string;
  at: number;
  reason: string;
  devices: number;
  controls: number;
}

export interface Initial {
  show: Show;
  live: Live;
  link: LinkStatus;
  notice: string | null;
}
