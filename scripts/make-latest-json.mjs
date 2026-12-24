// Gera o latest.json do updater, com o endereço público do instalador na release. As notas são o CHANGELOG.md inteiro:
// o app escolhe o que mostrar conforme a versão que cada pessoa tem instalada.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [tag, repo] = process.argv.slice(2);
if (!tag || !repo) {
  console.error("Uso: node scripts/make-latest-json.mjs <tag> <owner/repo>");
  process.exit(1);
}

const bundleDir = "src-tauri/target/release/bundle/nsis";
const sigFile = readdirSync(bundleDir).find((file) => file.endsWith("-setup.exe.sig"));
if (!sigFile) {
  console.error(`Nenhum .sig encontrado em ${bundleDir}`);
  process.exit(1);
}
const signature = readFileSync(join(bundleDir, sigFile), "utf8").trim();

const installer = sigFile.replace(/\.sig$/, "");
const url = `https://github.com/${repo}/releases/download/${tag}/${installer}`;

const manifest = {
  version: tag.replace(/^v/, ""),
  notes: readFileSync("CHANGELOG.md", "utf8"),
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": { signature, url },
  },
};
writeFileSync("latest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log(`latest.json gerado para ${manifest.version} → ${url}`);
