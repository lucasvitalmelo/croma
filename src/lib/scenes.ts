// Cenas: uma foto do palco todo, aplicada com transição.
import { newId } from "./example";
import { blend, can, liveOf } from "./rules";
import { edit, get, update, writeLive } from "./store";
import type { DeviceLive, Live, Scene, Show } from "./types";

const STEP = 25;
const FIELDS = ["level", "color", "temperature", "wheel", "pan", "tilt", "strobe"] as const;
type Field = (typeof FIELDS)[number];

// A fumaça fica de fora: nem o dispositivo nem os controles que só têm fumaça.
export function takePhoto(show: Show, live: Live): Pick<Scene, "devices" | "controls"> {
  const lights = show.devices.filter((d) => !can.smoke(d));
  const smoke = (id: string) => !lights.some((d) => d.id === id);
  const controls = show.controls.filter((c) => !c.master && !(c.devices.length && c.devices.every(smoke)));
  return structuredClone({
    devices: Object.fromEntries(lights.map((d) => [d.id, liveOf(live, d.id)])),
    controls: Object.fromEntries(controls.map((c) => [c.id, live.controls[c.id] ?? 0])),
  });
}

export function nextSceneName(show: Show): string {
  let number = show.scenes.length + 1;
  while (show.scenes.some((s) => s.name === `Cena ${number}`)) number++;
  return `Cena ${number}`;
}

export function recordScene(name: string, fade: number): void {
  const scene: Scene = { id: newId(), name, fade, ...takePhoto(get().show, get().live) };
  edit((show) => void show.scenes.push(scene));
  update({ scene: scene.id, recording: false });
}

const mix = (a: number, b: number, k: number): number => (k >= 1 ? b : a + (b - a) * k);

function between(from: DeviceLive, to: DeviceLive, k: number): DeviceLive {
  // Uma luz apagada troca de cor e de posição antes de acender, sem mostrar o caminho.
  const rest = from.level > 0 ? k : 1;
  return {
    level: mix(from.level, to.level, k),
    color: rest >= 1 ? to.color : blend(from.color, to.color, rest),
    temperature: mix(from.temperature, to.temperature, rest),
    pan: mix(from.pan, to.pan, rest),
    tilt: mix(from.tilt, to.tilt, rest),
    // Disco e strobo não têm meio-termo.
    wheel: to.wheel,
    strobe: to.strobe,
  };
}

let timer: ReturnType<typeof setTimeout> | undefined;

export function applyScene(scene: Scene): void {
  clearTimeout(timer);
  const { show, live } = get();
  const began = performance.now();
  const devices = show.devices
    .filter((d) => scene.devices[d.id])
    .map(({ id }) => ({ id, from: liveOf(live, id), to: scene.devices[id], pending: new Set<Field>(FIELDS), last: null as DeviceLive | null }));
  const controls = show.controls
    .filter((c) => !c.master && scene.controls[c.id] !== undefined)
    .map((c) => ({ id: c.id, members: c.devices, from: live.controls[c.id] ?? 0, to: scene.controls[c.id], last: null as number | null, touched: false }));

  function step(): void {
    const k = scene.fade > 0 ? Math.min(1, (performance.now() - began) / (scene.fade * 1000)) : 1;
    writeLive((next) => {
      // O que a pessoa mexer no meio do caminho fica com ela; o resto segue até o fim.
      for (const c of controls) {
        if (c.last !== null && next.controls[c.id] !== c.last && !c.touched) {
          c.touched = true;
          for (const d of devices) if (c.members.includes(d.id)) d.pending.delete("level");
        }
        if (!c.touched) next.controls[c.id] = c.last = mix(c.from, c.to, k);
      }
      for (const d of devices) {
        const current = { ...liveOf(next, d.id) };
        const { last } = d;
        if (last) for (const field of FIELDS) if (current[field] !== last[field]) d.pending.delete(field);
        const target = between(d.from, d.to, k);
        for (const field of d.pending) Object.assign(current, { [field]: target[field] });
        const faders = controls.filter((c) => c.members.includes(d.id));
        // O fader mexido e os que ainda andam seguem a regra da mesa: vale o mais alto.
        if (faders.some((c) => c.touched)) {
          current.level = Math.max(...show.controls.filter((c) => c.devices.includes(d.id)).map((c) => next.controls[c.id] ?? 0));
        }
        next.devices[d.id] = d.last = current;
      }
    });
    // Tempo de relógio, e não de quadro: a transição termina mesmo com a janela minimizada.
    if (k < 1) timer = setTimeout(step, STEP);
  }
  step();
  update({ scene: scene.id });
}
