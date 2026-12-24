import type { JSX } from "react";
import { KINDS } from "../lib/rules";
import type { Kind, ShortcutIconName } from "../lib/types";
import DeviceIcon from "./DeviceIcon";
import Icon from "./Icon";

const GENERAL = { all: "Todas as luzes", star: "Estrela", mic: "Microfone", music: "Música", people: "Público", sun: "Luz ambiente" } as const;
const DEVICES = (Object.keys(KINDS) as Kind[]).filter((kind) => kind !== "other");

export const SHORTCUT_ICONS: [ShortcutIconName, string][] = [
  ...DEVICES.map((kind): [ShortcutIconName, string] => [kind as ShortcutIconName, KINDS[kind].name]),
  ...(Object.entries(GENERAL) as [ShortcutIconName, string][]),
];

// Um nome desconhecido, de uma versão mais nova, aparece sem ícone.
function ShortcutIcon({ name }: { name: string | null | undefined }): JSX.Element | null {
  if (!name) return null;
  if (name in GENERAL) return <Icon name={name as keyof typeof GENERAL} />;
  const kind = DEVICES.find((k) => k === name);
  return kind ? <span className={`sc ${kind}`}><DeviceIcon kind={kind} color="none" /></span> : null;
}

export default ShortcutIcon;
