import { useRef, type JSX, type PointerEvent, type ReactNode } from "react";
import { can, clamp, css, liveOf, paletteColor, palettePoint, wheelSlots, type Ability } from "../lib/rules";
import { newId } from "../lib/example";
import { change, get, selectedWith, setLive, setSelected, useStore } from "../lib/store";
import type { Rgb } from "../lib/types";

function Group({ ability, title, children }: { ability: Ability; title: string; children: ReactNode }): JSX.Element | null {
  const { show } = useStore();
  const total = show.devices.filter(can[ability]).length;
  const count = selectedWith(ability).length;
  if (!total) return null;
  return (
    <div className="gp" aria-label={title} role="group">
      <div className="hd">
        <h2>{title}</h2>
        <small>{count ? `${count} de ${total}` : "Selecione no palco"}</small>
      </div>
      {count > 0 && children}
    </div>
  );
}

function Pad({ id, label, point, color, onMove }: { id: string; label: string; point: [number, number]; color?: string; onMove: (x: number, y: number) => void }): JSX.Element {
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    onMove(clamp((e.clientX - box.left) / box.width), clamp((e.clientY - box.top) / box.height));
  };
  return (
    <div
      id={id}
      role="img"
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => e.buttons > 0 && move(e)}
    >
      <div className="dot" style={{ left: `${point[0] * 100}%`, top: `${point[1] * 100}%`, background: color }} />
    </div>
  );
}

function Adjust(): JSX.Element {
  const { show, live } = useStore();
  // O branco não diz de que cor veio: lembra o último ponto tocado, para o marcador não pular.
  const touched = useRef<{ point: [number, number]; color: string } | null>(null);
  const first = (ability: Ability) => {
    const device = selectedWith(ability)[0];
    return device && { device, state: liveOf(live, device.id) };
  };
  const color = first("color")?.state.color ?? [255, 255, 255];
  const point = touched.current?.color === css(color as Rgb) ? touched.current.point : palettePoint(color as Rgb);
  const wheel = first("wheel");
  const mover = first("move")?.state;
  const any = show.devices.some((d) => (["color", "temperature", "wheel", "move", "strobe"] as Ability[]).some((a) => can[a](d)));

  function setColor(next: Rgb): void {
    setSelected("color", () => ({ color: next }));
  }

  function savePosition(): void {
    const values = Object.fromEntries(
      selectedWith("move").map((d) => {
        const { pan, tilt } = liveOf(get().live, d.id);
        return [d.id, [pan, tilt] as [number, number]];
      }),
    );
    change((s) => void s.positions.push({ id: newId(), name: `Posição ${s.positions.length + 1}`, values }));
  }

  function applyPosition(values: Record<string, [number, number]>): void {
    const movers = selectedWith("move").filter((d) => values[d.id]);
    setLive((next) => {
      for (const d of movers) next.devices[d.id] = { ...liveOf(next, d.id), pan: values[d.id][0], tilt: values[d.id][1] };
    });
  }

  return (
    <>
      <Group ability="color" title="Cor">
        <Pad
          id="pal"
          label="Paleta livre de cores"
          point={point}
          color={css(color as Rgb)}
          onMove={(x, y) => {
            const next = paletteColor(x, y);
            touched.current = { point: [x, y], color: css(next) };
            setColor(next);
          }}
        />
        <small>{`Vermelho ${color[0]}, verde ${color[1]}, azul ${color[2]}`}</small>
        <div id="sw">
          {show.colors.map((c, i) => (
            <button key={i} aria-label={`Cor salva ${i + 1}`} style={{ background: css(c) }} onClick={() => setColor(c)} />
          ))}
          <button aria-label="Salvar cor atual" onClick={() => change((s) => void s.colors.push(color as Rgb))}>+</button>
        </div>
      </Group>
      <Group ability="temperature" title="Temperatura">
        <div>
          <input
            type="range" id="temp" min={0} max={100} aria-label="De quente a frio"
            value={(first("temperature")?.state.temperature ?? 0.5) * 100}
            onChange={(e) => setSelected("temperature", () => ({ temperature: Number(e.target.value) / 100 }))}
          />
          <div className="hd"><small>Quente</small><small>Frio</small></div>
        </div>
      </Group>
      <Group ability="wheel" title="Cor do disco">
        <div className="wrap">
          {wheel && wheelSlots(wheel.device).map((slot, i) => (
            <button key={i} aria-pressed={wheel.state.wheel === i} onClick={() => setSelected("wheel", (d) => (i < wheelSlots(d).length ? { wheel: i } : {}))}>
              <em style={{ background: css(slot.color) }} />
              {slot.name}
            </button>
          ))}
        </div>
      </Group>
      <Group ability="move" title="Movimento">
        <Pad
          id="xy"
          label="Movimento horizontal e vertical"
          point={[mover?.pan ?? 0.5, mover?.tilt ?? 0.5]}
          onMove={(pan, tilt) => setSelected("move", () => ({ pan, tilt }))}
        />
        <small>Posições salvas</small>
        <div className="wrap">
          {show.positions.map((p) => <button key={p.id} onClick={() => applyPosition(p.values)}>{p.name}</button>)}
          <button className="tag" onClick={savePosition}>+ Salvar</button>
        </div>
      </Group>
      <Group ability="strobe" title="Strobo">
        <div>
          <input
            type="range" id="strobe" min={0} max={100} aria-label="Velocidade do strobo"
            value={(first("strobe")?.state.strobe ?? 0) * 100}
            onChange={(e) => setSelected("strobe", () => ({ strobe: Number(e.target.value) / 100 }))}
          />
          <div className="hd"><small>Desligado</small><small>Rápido</small></div>
        </div>
      </Group>
      <div id="free">
        <small>{any ? "Espaço livre para as próximas funções" : "Cor, movimento e outros ajustes aparecem aqui conforme os dispositivos do palco."}</small>
      </div>
    </>
  );
}

export default Adjust;
