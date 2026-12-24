import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emptyShow, example } from "./example";
import { applyScene, takePhoto } from "./scenes";
import { get, moveStrips, setLive, setSelected, select, start } from "./store";
import type { Live, Scene } from "./types";

vi.mock("./api", () => ({ api: { saveShow: vi.fn(() => Promise.resolve()), setLive: vi.fn(() => Promise.resolve()) } }));

const control = (name: string) => get().show.controls.find((c) => c.name === name)!;
const fader = (name: string) => get().live.controls[control(name).id];
const light = (name: string) => get().live.devices[control(name).devices[0]];
const scene = (name: string): Scene => get().show.scenes.find((s) => s.name === name)!;

beforeEach(() => {
  vi.useFakeTimers();
  const { show, live } = example(emptyShow());
  start({ show, live, link: { state: "off" }, notice: null });
});
afterEach(() => vi.useRealTimers());

it("a foto deixa fora a fumaça e o Geral", () => {
  const photo = takePhoto(get().show, get().live);
  expect(Object.keys(photo.devices)).toHaveLength(24);
  expect(photo.controls).not.toHaveProperty(control("Fumaça").id);
  expect(photo.controls).not.toHaveProperty(control("Geral").id);
  expect(photo.controls[control("Canhões").id]).toBe(0.5);
});

it("a transição leva luz e fader juntos até o valor exato", () => {
  setLive((live) => void Object.assign(live, { master: 0.8, blackout: true }));
  applyScene(scene("Fala"));
  expect(fader("Canhões")).toBeCloseTo(0.5);
  vi.advanceTimersByTime(1500);
  expect(fader("Canhões")).toBeCloseTo(0.7, 1);
  expect(light("Canhões").level).toBeCloseTo(fader("Canhões"));
  vi.advanceTimersByTime(2000);
  expect([fader("Canhões"), light("Canhões").level, light("Pars do alto").color]).toEqual([0.9, 0.9, [255, 170, 80]]);
  expect(fader("Fumaça")).toBe(0.4);
  expect([get().live.master, get().live.blackout, get().scene]).toEqual([0.8, true, scene("Fala").id]);
});

it("mexer em um fader no meio fica com a pessoa, e o resto termina", () => {
  applyScene(scene("Fala"));
  vi.advanceTimersByTime(1000);
  moveStrips([[{ control: control("Canhões") }, 0.1]]);
  expect(get().scene).toBeNull();
  vi.advanceTimersByTime(3000);
  expect([fader("Canhões"), light("Canhões").level]).toEqual([0.1, 0.1]);
  expect([fader("Pars do alto"), light("Pars do alto").level]).toEqual([0.25, 0.25]);
});

it("com a luz em dois controles, vale o fader mais alto durante e depois", () => {
  applyScene(scene("Fala"));
  vi.advanceTimersByTime(1000);
  moveStrips([[{ control: control("Todos os pars") }, 0.4]]);
  expect(light("Pars do alto").level).toBeCloseTo(fader("Pars do alto"));
  vi.advanceTimersByTime(3000);
  expect([fader("Todos os pars"), fader("Pars do alto"), light("Pars do alto").level]).toEqual([0.4, 0.25, 0.4]);
});

it("mudar a cor no meio não prende a intensidade", () => {
  select([control("Pars do alto").devices[0]]);
  applyScene(scene("Fala"));
  vi.advanceTimersByTime(500);
  setSelected("color", () => ({ color: [0, 255, 0] }));
  vi.advanceTimersByTime(4000);
  expect(light("Pars do alto")).toMatchObject({ color: [0, 255, 0], level: 0.25 });
});

it("outra cena no meio do caminho assume de onde a luz está", () => {
  applyScene(scene("Fala"));
  vi.advanceTimersByTime(1500);
  const middle = fader("Canhões");
  applyScene(scene("Azul"));
  expect(fader("Canhões")).toBeCloseTo(middle);
  vi.advanceTimersByTime(5000);
  expect([fader("Canhões"), light("Canhões").level]).toEqual([0.2, 0.2]);
});

it("luz apagada troca de cor antes de acender, e sem transição vai direto", () => {
  const id = control("Pars do alto").devices[0];
  setLive((live: Live) => void (live.devices[id] = { ...live.devices[id], level: 0, color: [255, 0, 0] }));
  applyScene(scene("Azul"));
  expect(light("Pars do alto")).toMatchObject({ level: 0, color: [0, 60, 255] });
  applyScene({ ...scene("Fala"), fade: 0 });
  expect(light("Pars do alto").level).toBe(0.25);
  expect(vi.getTimerCount()).toBeLessThanOrEqual(2);
});
