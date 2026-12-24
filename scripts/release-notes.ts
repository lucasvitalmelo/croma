// Imprime os itens do CHANGELOG.md de uma versão, para o texto da release no GitHub.
// Uso: node scripts/release-notes.ts 0.5.0
import { readFileSync } from "node:fs";
import { parseChangelog } from "../src/lib/changelog.ts";

const version = process.argv[2];
const release = parseChangelog(readFileSync("CHANGELOG.md", "utf8")).find((r) => r.version === version);
if (!release || release.items.length === 0) {
  console.error(`O CHANGELOG.md não tem itens para a versão ${version}.`);
  process.exit(1);
}
console.log(release.items.map((item) => `- ${item}`).join("\n"));
