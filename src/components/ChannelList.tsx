import { useState, type JSX } from "react";
import { CHANNELS } from "../lib/rules";
import type { Channel, ChannelFunction, Rgb, WheelSlot } from "../lib/types";
import { NumberField, SelectField, TextField } from "./fields";

interface Props {
  address: number;
  channels: Channel[];
  undoable: boolean;
  onChange: (channels: Channel[]) => void;
  // Mudança de um valor: o próprio campo já criou o passo de desfazer.
  onTweak: (channels: Channel[]) => void;
  onRemove: (index: number) => void;
}

const FUNCTIONS = Object.entries(CHANNELS).map(([key, { label }]) => [key, label] as [string, string]);
const toHex = (color: Rgb) => `#${color.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const fromHex = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

function Parameters({ channel, undoable, onChange, onTweak }: { channel: Channel; undoable: boolean; onChange: (c: Channel) => void; onTweak: (c: Channel) => void }): JSX.Element | null {
  const number = (label: string, value: number, apply: (v: number) => Channel) => (
    <NumberField label={label} value={value} min={0} max={255} undoable={undoable} onChange={(v) => onTweak(apply(v))} />
  );
  switch (channel.function) {
    case "fixed":
      return <div className="params">{number("Valor, de 0 a 255", channel.value, (value) => ({ ...channel, value }))}</div>;
    case "pan":
    case "tilt":
      return (
        <div className="params">
          <label className="ck">
            <input type="checkbox" checked={channel.inverted} onChange={(e) => onChange({ ...channel, inverted: e.target.checked })} />
            Inverter o sentido
          </label>
        </div>
      );
    case "strobe":
      return (
        <div className="params">
          {number("Valor com a luz aberta, sem piscar", channel.open, (open) => ({ ...channel, open }))}
          <div className="two">
            {number("Mais lento", channel.from, (from) => ({ ...channel, from }))}
            {number("Mais rápido", channel.to, (to) => ({ ...channel, to }))}
          </div>
        </div>
      );
    case "colorWheel": {
      const set = (i: number, patch: Partial<WheelSlot>) => ({ ...channel, slots: channel.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
      return (
        <div className="params">
          {channel.slots.map((slot, i) => (
            <div key={i} className="slot">
              <input type="color" aria-label={`Cor de ${slot.name}`} value={toHex(slot.color)} onChange={(e) => onTweak(set(i, { color: fromHex(e.target.value) }))} />
              <TextField label={`Nome da cor ${i + 1}`} hideLabel value={slot.name} max={14} undoable={undoable} onChange={(name) => onTweak(set(i, { name }))} />
              <input
                type="number" min={0} max={255} aria-label={`Valor DMX de ${slot.name}`} value={slot.value}
                onChange={(e) => onTweak(set(i, { value: Math.max(0, Math.min(255, Math.round(Number(e.target.value)))) }))}
              />
              <button aria-label={`Tirar ${slot.name}`} style={{ padding: 0 }} onClick={() => onChange({ ...channel, slots: channel.slots.filter((_, j) => j !== i) })}>×</button>
            </div>
          ))}
          <button className="tag" onClick={() => onChange({ ...channel, slots: [...channel.slots, { name: `Cor ${channel.slots.length + 1}`, color: [255, 255, 255], value: 0 }] })}>
            + Cor do disco
          </button>
        </div>
      );
    }
    default:
      return null;
  }
}

function ChannelList({ address, channels, undoable, onChange, onTweak, onRemove }: Props): JSX.Element {
  const [open, setOpen] = useState(false);
  const replace = (i: number, channel: Channel) => channels.map((c, j) => (j === i ? channel : c));
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{`${channels.length} ${channels.length === 1 ? "canal" : "canais"}, confira com o manual`}</summary>
      <div className="chs">
        {channels.map((channel, i) => (
          <section key={i} aria-label={`Canal ${address + i}`}>
            <div>
              <small>{address + i}</small>
              <SelectField
                label={`Função do canal ${i + 1}`} hideLabel value={channel.function} options={FUNCTIONS}
                onChange={(f) => onChange(replace(i, CHANNELS[f as ChannelFunction].make()))}
              />
              <button aria-label={`Remover canal ${i + 1}`} style={{ padding: 0 }} onClick={() => onRemove(i)}>×</button>
            </div>
            <Parameters channel={channel} undoable={undoable} onChange={(c) => onChange(replace(i, c))} onTweak={(c) => onTweak(replace(i, c))} />
          </section>
        ))}
      </div>
      <button className="tag" style={{ width: "100%", marginTop: 6 }} onClick={() => onChange([...channels, CHANNELS.fixed.make()])}>+ Canal</button>
    </details>
  );
}

export default ChannelList;
