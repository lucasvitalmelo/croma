// Confere versão e CHANGELOG antes do merge. Roda no `npm run check` e no CI de cada PR.
//
// Regras:
// 1. O topo do CHANGELOG.md é a versão do package.json, com pelo menos um item.
// 2. Se o PR mexe no app (src/, src-tauri/, public/...), a versão tem que ser maior que a da main.
//
// Uso: node scripts/check-release.ts   (BASE_REF muda a branch de comparação; padrão origin/main)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { compareVersions, parseChangelog } from "../src/lib/changelog.ts";

const APP_PATHS = ["src/", "src-tauri/", "public/", "index.html", "vite.config.ts", "package-lock.json", "tsconfig.json"];
const NOT_APP = [/\.test\.tsx?$/, /^src\/test\//];

const errors: string[] = [];
const git = (...args: string[]): string => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

const version: string = JSON.parse(readFileSync("package.json", "utf8")).version;
const [top] = parseChangelog(readFileSync("CHANGELOG.md", "utf8"));

if (!top) {
  errors.push("O CHANGELOG.md não tem nenhuma seção de versão (## [X.Y.Z] - AAAA-MM-DD).");
} else if (top.version !== version) {
  errors.push(
    `A primeira seção do CHANGELOG.md é ${top.version}, mas o package.json está em ${version}. ` +
      `Adicione "## [${version}] - AAAA-MM-DD" no topo, com o resumo da mudança.`,
  );
} else if (top.items.length === 0) {
  errors.push(`A seção ${version} do CHANGELOG.md está vazia. Escreva pelo menos um item "- ..." para quem usa o app.`);
}

const base = process.env.BASE_REF ?? "origin/main";
let baseExists = true;
try {
  git("rev-parse", "--verify", "--quiet", base);
} catch {
  baseExists = false;
}

if (!baseExists) {
  console.warn(`Aviso: ${base} não encontrado; pulando a comparação de versão com a main (rode "git fetch").`);
} else {
  const mergeBase = git("merge-base", base, "HEAD");
  const changed = [
    ...git("diff", "--name-only", mergeBase).split("\n"),
    ...git("ls-files", "--others", "--exclude-standard").split("\n"),
  ].filter(Boolean);
  const appFiles = changed.filter(
    (file) => APP_PATHS.some((path) => file.startsWith(path)) && !NOT_APP.some((rule) => rule.test(file)),
  );
  const baseVersion: string = JSON.parse(git("show", `${base}:package.json`)).version;

  if (appFiles.length > 0 && compareVersions(version, baseVersion) <= 0) {
    errors.push(
      `Este PR muda o app (${appFiles.slice(0, 3).join(", ")}${appFiles.length > 3 ? "…" : ""}), ` +
        `mas a versão continua ${version} (main: ${baseVersion}). ` +
        `Rode "npm version patch --no-git-tag-version" (correção) ou "npm version minor --no-git-tag-version" (recurso novo).`,
    );
  }
}

if (errors.length > 0) {
  console.error("\nVersão/CHANGELOG com problema:\n");
  for (const error of errors) console.error(`  ✗ ${error}\n`);
  process.exit(1);
}
console.log(`Versão ${version} e CHANGELOG ok.`);
