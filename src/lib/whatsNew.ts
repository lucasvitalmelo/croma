import changelog from "../../CHANGELOG.md?raw";
import { parseChangelog, releasesBetween, type Release } from "./changelog";

// Última versão cujas novidades o usuário já viu no sininho.
const KEY = "croma:last-seen-version";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

// Novidades das versões instaladas desde a última vez que o usuário abriu o sininho.
// Na primeira instalação não há o que mostrar: só grava a versão atual.
export function unseenReleases(current: string, storage: Storage, markdown = changelog): Release[] {
  try {
    const lastSeen = storage.getItem(KEY);
    if (lastSeen === null) {
      storage.setItem(KEY, current);
      return [];
    }
    return releasesBetween(parseChangelog(markdown), lastSeen, current);
  } catch {
    // Sem storage (modo privado, bloqueado), não mostra novidades em vez de quebrar o app.
    return [];
  }
}

export function markReleasesSeen(current: string, storage: Storage): void {
  try {
    storage.setItem(KEY, current);
  } catch {
    // Sem storage, as novidades só voltam a aparecer; nada a fazer.
  }
}
