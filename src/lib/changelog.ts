// Leitura do CHANGELOG.md. Usado pelo app (sininho) e pelos scripts de CI (node roda este .ts direto),
// por isso não importa nada: tem que funcionar igual nos dois lados.

export interface Release {
  version: string;
  items: string[];
}

const HEADING = /^## \[(\d+\.\d+\.\d+)\]/;
const ITEM = /^[-*] +(.+)$/;

export function parseChangelog(markdown: string): Release[] {
  const releases: Release[] = [];
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = HEADING.exec(line);
    if (heading) {
      releases.push({ version: heading[1], items: [] });
      continue;
    }
    const item = ITEM.exec(line);
    const current = releases[releases.length - 1];
    if (item && current) current.items.push(item[1].trim());
  }
  return releases;
}

// Negativo se a < b, zero se iguais, positivo se a > b. Só aceita X.Y.Z.
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

// Versões depois de `after` (exclusivo) até `upTo` (inclusivo), da mais nova para a mais antiga.
// `after` nulo pega tudo até `upTo`.
export function releasesBetween(releases: Release[], after: string | null, upTo: string): Release[] {
  return releases
    .filter((release) => compareVersions(release.version, upTo) <= 0)
    .filter((release) => after === null || compareVersions(release.version, after) > 0)
    .sort((a, b) => compareVersions(b.version, a.version));
}
