import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { CopyInfo, Initial, LinkStatus, Live, SearchResult, Show, UpdateStatus } from "./types";

// Todo acesso ao Rust passa por aqui.
export const api = {
  load: () => invoke<Initial>("load"),
  saveShow: (show: Show) => invoke<void>("save_show", { show }),
  setLive: (live: Live) => invoke<void>("set_live", { live }),
  // Precisa ser repetido enquanto o botão está pressionado: sem isso o Rust solta em 500 ms.
  hold: (ids: string[], identify: string | null) => invoke<void>("hold", { ids, identify }),

  search: () => invoke<SearchResult>("search"),
  connect: (ip: string, universes: [number, number]) => invoke<LinkStatus>("connect", { ip, universes }),
  disconnect: () => invoke<LinkStatus>("disconnect"),
  onLinkStatus: (callback: (status: LinkStatus) => void) => {
    const unlisten = listen<LinkStatus>("link-status", (event) => callback(event.payload));
    return () => void unlisten.then((stop) => stop());
  },

  copies: () => invoke<CopyInfo[]>("copies"),
  makeCopy: (show: Show, reason: string) => invoke<boolean>("make_copy", { show, reason }),
  readCopy: (id: string) => invoke<Show>("read_copy", { id }),
  exportShow: (show: Show, name: string) => invoke<boolean>("export_show", { show, name }),
  importShow: () => invoke<Show | null>("import_show"),

  getVersion: () => invoke<string>("get_version"),
  getUpdateStatus: () => invoke<UpdateStatus>("get_update_status"),
  checkForUpdates: () => invoke<void>("check_for_updates"),
  installUpdate: () => void invoke("install_update"),
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => {
    const unlisten = listen<UpdateStatus>("update-status", (event) => callback(event.payload));
    // O listen é assíncrono: rebusca o estado quando ele estiver ativo, para não perder um evento emitido no meio.
    void unlisten.then(() => invoke<UpdateStatus>("get_update_status").then(callback));
    return () => void unlisten.then((stop) => stop());
  },
};

// Avisa o Rust que a tela montou, para trocar a splash pela janela principal.
export const appReady = (): Promise<void> => invoke("app_ready");
