import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { emptyShow } from "./lib/example";
import type { Show } from "./lib/types";

const { api } = vi.hoisted(() => {
  const ok = () => vi.fn(() => Promise.resolve() as Promise<unknown>);
  return {
    api: {
      load: ok(), saveShow: ok(), setLive: ok(), hold: ok(), search: ok(), connect: ok(), disconnect: ok(),
      copies: ok(), makeCopy: ok(), readCopy: ok(), exportShow: ok(), importShow: ok(),
      getVersion: ok(), checkForUpdates: ok(), installUpdate: vi.fn(),
      onLinkStatus: () => () => {}, onUpdateStatus: () => () => {},
    },
  };
});
vi.mock("./lib/api", () => ({ api, appReady: () => Promise.resolve() }));

const LIVE = { devices: {}, controls: {}, master: 1, blackout: false };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => userEvent.click(button(name));
const saved = (): Show => vi.mocked(api.saveShow).mock.lastCall?.[0 as never] as unknown as Show;

beforeEach(() => {
  vi.clearAllMocks();
  api.load.mockResolvedValue({ show: emptyShow(), live: LIVE, link: { state: "off" }, notice: null });
  api.getVersion.mockResolvedValue("0.1.0");
  api.copies.mockResolvedValue([]);
  api.makeCopy.mockResolvedValue(true);
});

async function openExample(): Promise<void> {
  render(<App />);
  await userEvent.click(await screen.findByRole("button", { name: "Ver com exemplo" }));
}

it("monta o palco do zero, com endereços em sequência", async () => {
  render(<App />);
  await userEvent.click(await screen.findByRole("button", { name: "Montar meu palco" }));
  const count = screen.getByLabelText("Quantidade");
  await userEvent.clear(count);
  await userEvent.type(count, "3");
  await click("Adicionar");
  await waitFor(() => expect(saved().devices.map((d) => [d.label, d.address])).toEqual([["P1", 1], ["P2", 8], ["P3", 15]]));
  expect(saved().controls[1].name).toBe("Pars");
  await click("Concluir edição");
  expect(api.makeCopy).toHaveBeenCalledWith(expect.anything(), "Ao concluir a edição");
});

it("recusa um endereço em conflito sem salvar", async () => {
  await openExample();
  await click("Editar");
  await click("Par LED P1");
  await waitFor(() => expect(api.saveShow).toHaveBeenCalled());
  const address = screen.getByLabelText<HTMLInputElement>(/Endereço inicial/);
  const before = Number(address.value);
  await userEvent.clear(address);
  await userEvent.type(address, "1");
  expect(screen.getByRole("alert").textContent).toContain("Já usado por B1");
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(saved().devices.find((d) => d.label === "P1")?.address).toBe(before);
});

it("o fader do grupo e a cor salva chegam ao Rust", async () => {
  await openExample();
  const slider = screen.getByRole("slider", { name: "Intensidade Canhões" });
  fireEvent.keyDown(slider, { key: "End" });
  expect(slider.getAttribute("aria-valuenow")).toBe("100");
  await userEvent.click(within(screen.getByRole("group", { name: "Cor" })).getByRole("button", { name: "Cor salva 2" }));
  await waitFor(() => {
    const live = vi.mocked(api.setLive).mock.lastCall?.[0 as never] as unknown as typeof LIVE & { devices: Record<string, { level: number; color: number[] }> };
    const states = Object.values(live.devices);
    expect(states.filter((d) => d.color.join() === "255,0,0")).toHaveLength(4);
    expect(states.filter((d) => d.level === 1)).toHaveLength(4);
  });
});

it("mover um fader não move os outros da mesa", async () => {
  await openExample();
  const value = (name: string) => screen.getByRole("slider", { name: `Intensidade ${name}` }).getAttribute("aria-valuenow");
  fireEvent.keyDown(screen.getByRole("slider", { name: "Intensidade Todos os pars" }), { key: "End" });
  expect(["Todos os pars", "Pars do alto", "Pars do meio", "Canhões"].map(value)).toEqual(["100", "70", "70", "50"]);
  expect(button("Par LED P1").dataset.level).toBe("1.00");
  fireEvent.keyDown(screen.getByRole("slider", { name: "Intensidade Todos os pars" }), { key: "Home" });
  expect(button("Par LED P1").dataset.level).toBe("0.70");
});

it("a fumaça só sai enquanto segura, e solta ao trocar de janela", async () => {
  await openExample();
  const release = button("Soltar Fumaça");
  const smoke = button("Fumaça F1");
  expect(smoke.dataset.level).toBe("0.00");
  fireEvent.pointerDown(release);
  expect(smoke.dataset.level).toBe("0.40");
  // Repete para o Rust saber que a tela continua viva.
  await waitFor(() => expect(api.hold.mock.calls.length).toBeGreaterThan(2));
  act(() => void window.dispatchEvent(new Event("blur")));
  expect(smoke.dataset.level).toBe("0.00");
  expect(api.hold).toHaveBeenLastCalledWith([], null);
});

it("excluir pede confirmação, e desfazer traz de volta", async () => {
  await openExample();
  await click("Editar");
  await click("Editar Canhões");
  await click("Excluir");
  const dialog = screen.getByRole("dialog");
  expect(document.activeElement?.textContent).toBe("Cancelar");
  await userEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  expect(screen.getByRole("slider", { name: "Intensidade Canhões" })).toBeTruthy();
  await click("Excluir");
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Excluir" }));
  expect(screen.queryByRole("slider", { name: "Intensidade Canhões" })).toBeNull();
  await click("Desfazer");
  expect(screen.getByRole("slider", { name: "Intensidade Canhões" })).toBeTruthy();
});

it("o atalho Todos não pode ser excluído", async () => {
  await openExample();
  await click("Editar");
  await click("Todos");
  expect(screen.queryByRole("button", { name: /Excluir/ })).toBeNull();
});

it("incluir um dispositivo em um controle pelo palco", async () => {
  await openExample();
  await click("Editar");
  await click("Editar Canhões");
  fireEvent.keyDown(button("Par LED P1"), { key: "Enter" });
  await waitFor(() => expect(saved().controls.find((c) => c.name === "Canhões")?.devices).toHaveLength(5));
});

it("a posição guarda um valor para cada beam", async () => {
  await openExample();
  // O atalho vem antes do controle de mesmo nome.
  await userEvent.click(screen.getAllByRole("button", { name: "Beams" })[0]);
  await click("Centro");
  await waitFor(() => {
    const live = vi.mocked(api.setLive).mock.lastCall?.[0 as never] as unknown as { devices: Record<string, { pan: number }> };
    const pans = new Set(Object.values(live.devices).map((d) => d.pan));
    expect(pans.size).toBeGreaterThan(3);
  });
});

it("conecta em um Lumikit encontrado e lembra dele", async () => {
  api.search.mockResolvedValue({ found: [{ ip: "2.0.0.30", name: "PRO 2", universes: [4, 5], reachable: true, needs: null }], portInUse: false, addresses: [] });
  api.connect.mockResolvedValue({ state: "connected", ip: "2.0.0.30" });
  render(<App />);
  await userEvent.click(await screen.findByRole("button", { name: "Lumikit desconectado" }));
  await click("Procurar Lumikit");
  await userEvent.click(await screen.findByRole("button", { name: "Conectar" }));
  expect(api.connect).toHaveBeenCalledWith("2.0.0.30", [4, 5]);
  await waitFor(() => expect(saved().connection).toEqual({ ip: "2.0.0.30", universes: [4, 5] }));
});

it("não troca a montagem se a cópia de segurança falhar", async () => {
  await openExample();
  api.importShow.mockResolvedValue(emptyShow());
  await click("Ajustes");
  await click("Abrir um backup");
  api.makeCopy.mockRejectedValue("disco cheio");
  await userEvent.click(await screen.findByRole("button", { name: "Usar" }));
  expect(await screen.findByText("disco cheio")).toBeTruthy();
  expect(button("Par LED P1")).toBeTruthy();
});
