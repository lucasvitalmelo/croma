import { describe, expect, it } from "vitest";
import { compareVersions, parseChangelog, releasesBetween } from "./changelog";

const SAMPLE = `# Novidades

Texto de introdução que deve ser ignorado.

## [0.3.0] - 2026-12-01

- Item três A
* Item três B

## [0.2.0] - 2026-11-20

- Item dois

## [0.1.0] - 2026-11-01

- Item um
`;

describe("parseChangelog", () => {
  it("lê cada versão com seus itens, na ordem do arquivo", () => {
    expect(parseChangelog(SAMPLE)).toEqual([
      { version: "0.3.0", items: ["Item três A", "Item três B"] },
      { version: "0.2.0", items: ["Item dois"] },
      { version: "0.1.0", items: ["Item um"] },
    ]);
  });

  it("aceita quebras de linha do Windows", () => {
    expect(parseChangelog("## [1.0.0] - 2026-01-01\r\n- Item\r\n")).toEqual([{ version: "1.0.0", items: ["Item"] }]);
  });

  it("ignora itens antes do primeiro cabeçalho de versão", () => {
    expect(parseChangelog("- solto\n## [1.0.0]\n- dentro")).toEqual([{ version: "1.0.0", items: ["dentro"] }]);
  });
});

describe("compareVersions", () => {
  it("compara número a número, não como texto", () => {
    expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("1.2.3", "1.3.0")).toBeLessThan(0);
  });
});

describe("releasesBetween", () => {
  const releases = parseChangelog(SAMPLE);

  it("pega as versões depois da instalada até a nova", () => {
    expect(releasesBetween(releases, "0.1.0", "0.3.0").map((r) => r.version)).toEqual(["0.3.0", "0.2.0"]);
  });

  it("não inclui versões acima do limite", () => {
    expect(releasesBetween(releases, "0.1.0", "0.2.0").map((r) => r.version)).toEqual(["0.2.0"]);
  });

  it("sem versão anterior, pega tudo até o limite", () => {
    expect(releasesBetween(releases, null, "0.2.0").map((r) => r.version)).toEqual(["0.2.0", "0.1.0"]);
  });
});
