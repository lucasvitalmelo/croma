import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { UpdateStatus } from "../lib/types";
import UpdatePanel from "./UpdatePanel";

function show(status: UpdateStatus, news = [] as { version: string; items: string[] }[]) {
  const actions = { onCheck: vi.fn(), onInstall: vi.fn(), onNewsSeen: vi.fn() };
  render(<UpdatePanel version="0.1.0" status={status} news={news} {...actions} />);
  return actions;
}

describe("UpdatePanel", () => {
  it("só instala quando a pessoa pede", async () => {
    const { onInstall } = show({ state: "downloaded", version: "0.2.0", notes: "" });
    expect(onInstall).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Reiniciar e instalar" }));
    expect(onInstall).toHaveBeenCalledOnce();
  });

  it("não deixa verificar de novo durante o download", () => {
    show({ state: "downloading", percent: 40 });
    expect(screen.getByRole("status").textContent).toBe("Baixando atualização: 40%");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Verificar atualização" }).disabled).toBe(true);
  });

  it("mostra as novidades até a pessoa confirmar", async () => {
    const { onNewsSeen } = show({ state: "idle" }, [{ version: "0.2.0", items: ["Palco novo"] }]);
    expect(screen.getByText("Palco novo")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(onNewsSeen).toHaveBeenCalledOnce();
  });
});
