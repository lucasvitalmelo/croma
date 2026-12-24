import { describe, expect, it } from "vitest";
import { markReleasesSeen, unseenReleases } from "./whatsNew";

const CHANGELOG = `## [0.3.0]
- Novo três
## [0.2.0]
- Novo dois
## [0.1.0]
- Novo um
`;

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("unseenReleases", () => {
  it("na primeira instalação não mostra nada e grava a versão atual", () => {
    const storage = memoryStorage();
    expect(unseenReleases("0.3.0", storage, CHANGELOG)).toEqual([]);
    expect(unseenReleases("0.3.0", storage, CHANGELOG)).toEqual([]);
  });

  it("depois de atualizar mostra todas as versões puladas", () => {
    const storage = memoryStorage({ "croma:last-seen-version": "0.1.0" });
    expect(unseenReleases("0.3.0", storage, CHANGELOG).map((r) => r.version)).toEqual(["0.3.0", "0.2.0"]);
  });

  it("depois de marcar como visto, some", () => {
    const storage = memoryStorage({ "croma:last-seen-version": "0.2.0" });
    markReleasesSeen("0.3.0", storage);
    expect(unseenReleases("0.3.0", storage, CHANGELOG)).toEqual([]);
  });

  it("sem storage disponível, não quebra", () => {
    const broken = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(unseenReleases("0.3.0", broken, CHANGELOG)).toEqual([]);
    expect(() => markReleasesSeen("0.3.0", broken)).not.toThrow();
  });
});
