import { describe, expect, it } from "vitest";
import { KINDS, addressProblem, freeAddress, moveControl, nearLine, palettePoint, paletteColor, removeDevices, spread, visibleLevel } from "./rules";
import { emptyShow } from "./example";
import type { Control, Device, Kind, Live } from "./types";

const device = (id: string, address: number, kind: Kind = "par"): Device => ({
  id, kind, label: id.toUpperCase(), output: 1, address, channels: KINDS[kind].channels(), x: 50, y: 50, line: null, u: 0.5,
});
const live = (levels: Record<string, number>): Live => ({
  master: 1,
  blackout: false,
  controls: {},
  devices: Object.fromEntries(
    Object.entries(levels).map(([id, level]) => [id, { level, color: [255, 255, 255], temperature: 0.5, wheel: 0, pan: 0.5, tilt: 0.5, strobe: 0 }]),
  ),
});

describe("endereços", () => {
  it("diz quem já usa o canal", () => {
    const devices = [device("a", 8)];
    expect(addressProblem(devices, 1, 14, 1)).toBe("Já usado por A (canais 8 a 14).");
    expect(addressProblem(devices, 1, 15, 7)).toBe("");
    expect(addressProblem(devices, 2, 8, 7)).toBe("");
    expect(addressProblem(devices, 1, 10, 7, "a")).toBe("");
    expect(addressProblem([], 1, 512, 2)).toContain("512");
  });

  it("acha o próximo livre", () => {
    expect(freeAddress([device("a", 1)], 1, 7)).toBe(8);
    expect(freeAddress([], 1, 513)).toBeNull();
  });
});

describe("faders de grupo", () => {
  const control = (id: string, devices: string[]): Control => ({ id, name: id, devices, fixed: false, master: false });
  const [all, top, other] = [control("all", ["a", "b"]), control("top", ["a"]), control("other", ["c"])];
  const show = { ...emptyShow(), controls: [all, top, other] };

  it("não mexem uns nos outros, e vale o mais alto", () => {
    const state = live({});
    moveControl(show, state, top, 0.7);
    moveControl(show, state, all, 0.4);
    expect(state.controls).toEqual({ top: 0.7, all: 0.4 });
    expect([state.devices.a.level, state.devices.b.level]).toEqual([0.7, 0.4]);
    moveControl(show, state, all, 0.9);
    expect(state.controls.top).toBe(0.7);
    expect([state.devices.a.level, state.devices.b.level]).toEqual([0.9, 0.9]);
    moveControl(show, state, all, 0);
    expect([state.devices.a.level, state.devices.b.level]).toEqual([0.7, 0]);
  });

  it("não mudam a luz de quem está fora do controle", () => {
    const state = live({ c: 0.5 });
    moveControl(show, state, all, 1);
    expect(state.devices.c.level).toBe(0.5);
  });
});

it("a fumaça só aparece pressionada e ignora o Geral", () => {
  const state = { ...live({ f: 0.4 }), master: 0 };
  const smoke = device("f", 1, "smoke");
  expect(visibleLevel(smoke, state, [], null)).toBe(0);
  expect(visibleLevel(smoke, state, ["f"], null)).toBe(0.4);
});

it("a paleta acha de volta o ponto de cada cor", () => {
  for (const [x, y] of [[0, 0], [0.33, 0], [0.66, 0.5], [0.9, 0.2]]) {
    const [px, py] = palettePoint(paletteColor(x, y));
    expect(px).toBeCloseTo(x, 1);
    expect(py).toBeCloseTo(y, 1);
  }
});

it("encaixa só perto da linha e distribui por igual", () => {
  const line = { id: "l", name: "Fundo", x1: 0, y1: 50, x2: 100, y2: 50 };
  expect(nearLine([line], 25, 52, 1000, 500)?.u).toBeCloseTo(0.25);
  expect(nearLine([line], 25, 60, 1000, 500)).toBeNull();
  const devices = [device("a", 1), device("b", 8)].map((d, i) => ({ ...d, line: "l", u: i * 0.1 }));
  spread(devices, "l");
  expect(devices.map((d) => d.u)).toEqual([0.25, 0.75]);
});

it("excluir um dispositivo tira ele de tudo", () => {
  const show = emptyShow();
  show.devices = [device("a", 1), device("b", 8)];
  show.controls.push({ id: "c", name: "Pars", devices: ["a", "b"], fixed: false, master: false });
  show.positions = [{ id: "p", name: "Centro", values: { a: [0, 0], b: [1, 1] } }];
  removeDevices(show, ["a"]);
  expect(show.devices.map((d) => d.id)).toEqual(["b"]);
  expect(show.controls[1].devices).toEqual(["b"]);
  expect(show.positions[0].values).toEqual({ b: [1, 1] });
});
