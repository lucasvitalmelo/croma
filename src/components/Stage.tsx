import { useEffect, useRef, useState, type JSX, type PointerEvent } from "react";
import { KINDS, blend, can, clamp, css, liveOf, membersOf, nearLine, place, visibleColor, visibleLevel } from "../lib/rules";
import { change, get, loadExample, newLine, newShortcut, open, pickingMembers, select, setLive, setMembers, snap, startAdding, toggle, update, useStore } from "../lib/store";
import type { Device, Line } from "../lib/types";
import DeviceIcon from "./DeviceIcon";
import Icon from "./Icon";
import ShortcutIcon from "./ShortcutIcon";

// O mesmo tempo do fade do Rust (BLACKOUT_FADE) e da transição de .fading no CSS.
const BLACKOUT_FADE = 1000;

interface Drag {
  rect: DOMRect;
  x: number;
  y: number;
  moved: boolean;
  device?: Device;
  from?: [number, number];
  line?: Line;
  // Ponta da linha que está sendo puxada.
  end?: 1 | 2;
  box?: [number, number, number, number];
}

function Stage(): JSX.Element {
  const { show, live, selected, editing, panel, held, identify, hotLine } = useStore();
  const drag = useRef<Drag | null>(null);
  const [lasso, setLasso] = useState<Drag["box"]>();
  // Só durante o fade: fora dele, o palco acompanha os faders sem atraso.
  const [fading, setFading] = useState(false);
  const fadeEnd = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(fadeEnd.current), []);
  const { devices, lines, shortcuts } = show;
  const empty = !editing && !devices.length && !lines.length;

  function toggleBlackout(): void {
    setFading(true);
    clearTimeout(fadeEnd.current);
    fadeEnd.current = setTimeout(() => setFading(false), BLACKOUT_FADE);
    setLive((next) => void (next.blackout = !next.blackout));
  }

  function down(e: PointerEvent<HTMLDivElement>): void {
    const target = e.target as Element;
    if (target.closest("#empty")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const device = devices.find((d) => d.id === target.closest<HTMLElement>("[data-device]")?.dataset.device);
    const end = Number(target.getAttribute("data-end")) as 0 | 1 | 2;
    const lineId = end && panel?.kind === "line" ? panel.id : target.getAttribute("data-line");
    const line = editing && !device ? lines.find((l) => l.id === lineId) : undefined;
    drag.current = {
      rect, device, line,
      end: end || undefined,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      moved: false,
      from: device && place(device, lines),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent<HTMLDivElement>): void {
    const d = drag.current;
    if (!d) return;
    const { width, height, left, top } = d.rect;
    const x = clamp(e.clientX - left, 0, width);
    const y = clamp(e.clientY - top, 0, height);
    if (!d.moved) {
      if (Math.hypot(x - d.x, y - d.y) < 6) return;
      d.moved = true;
      if (editing && (d.device || d.line)) snap();
    }
    const dx = ((x - d.x) / width) * 100;
    const dy = ((y - d.y) / height) * 100;

    if (editing && d.device && d.from) {
      const id = d.device.id;
      const px = clamp(d.from[0] + dx, 2, 98);
      const py = clamp(d.from[1] + dy, 5, 95);
      const near = nearLine(lines, px, py, width, height);
      change((s) => {
        const device = s.devices.find((other) => other.id === id);
        if (device) Object.assign(device, { x: px, y: py, line: near?.line.id ?? null, u: near?.u ?? device.u });
      });
      update({ hotLine: near?.line.id ?? null });
      return;
    }
    if (d.line) {
      const from = d.line;
      if (d.end) {
        const other = d.end === 1 ? [from.x2, from.y2] : [from.x1, from.y1];
        let px = clamp((d.end === 1 ? from.x1 : from.x2) + dx, 2, 98);
        let py = clamp((d.end === 1 ? from.y1 : from.y2) + dy, 4, 96);
        // Perto de reta, fica reta.
        if ((Math.abs(py - other[1]) * height) / 100 < 12) py = other[1];
        if ((Math.abs(px - other[0]) * width) / 100 < 12) px = other[0];
        if (Math.hypot((px - other[0]) * width, (py - other[1]) * height) < 6000) return;
        change((s) => {
          const line = s.lines.find((l) => l.id === from.id);
          if (line) Object.assign(line, d.end === 1 ? { x1: px, y1: py } : { x2: px, y2: py });
        });
        return;
      }
      const mx = clamp(dx, 2 - Math.min(from.x1, from.x2), 98 - Math.max(from.x1, from.x2));
      const my = clamp(dy, 4 - Math.min(from.y1, from.y2), 96 - Math.max(from.y1, from.y2));
      change((s) => {
        const line = s.lines.find((l) => l.id === from.id);
        if (line) Object.assign(line, { x1: from.x1 + mx, x2: from.x2 + mx, y1: from.y1 + my, y2: from.y2 + my });
      });
      return;
    }
    d.box = [Math.min(x, d.x), Math.min(y, d.y), Math.abs(x - d.x), Math.abs(y - d.y)];
    setLasso(d.box);
  }

  function up(): void {
    const d = drag.current;
    drag.current = null;
    setLasso(undefined);
    if (hotLine) update({ hotLine: null });
    if (!d) return;
    const picking = pickingMembers();
    if (d.box) {
      const [x, y, w, h] = d.box;
      const inside = devices
        .filter((device) => {
          const [px, py] = place(device, lines);
          const [cx, cy] = [(px / 100) * d.rect.width, (py / 100) * d.rect.height];
          return cx >= x && cx <= x + w && cy >= y && cy <= y + h;
        })
        .map((device) => device.id);
      if (picking) return setMembers([...selected, ...inside]);
      if (!editing || panel?.kind === "add") return select([...selected, ...inside]);
      select(inside);
      return open(inside.length > 1 ? { kind: "multi" } : inside.length ? { kind: "device", id: inside[0] } : null);
    }
    if (d.moved) return;
    if (d.device) return tap(d.device.id);
    if (!editing) return select([]);
    if (!picking && panel?.kind !== "add" && !d.end) open(d.line ? { kind: "line", id: d.line.id } : null);
  }

  function tap(id: string): void {
    if (editing && !pickingMembers()) open({ kind: "device", id });
    else toggle(id);
  }

  const count = selected.length;
  return (
    <section id="sSec" aria-label="Palco">
      <div className="bar" id="top">
        <div className="side">
          <h2>Palco</h2>
          <small aria-live="polite">
            {count ? `${count} ${count > 1 ? "selecionados" : "selecionado"}` : devices.length ? "Toque ou arraste para selecionar" : ""}
          </small>
          {!editing && count > 0 && (
            <button className="sq" title="Limpar seleção" aria-label="Limpar seleção" onClick={() => select([])}><Icon name="clear" /></button>
          )}
        </div>
        <button id="black" aria-pressed={live.blackout} onClick={toggleBlackout}>
          <Icon name="blackout" />
          {live.blackout ? "Blackout ligado" : "Blackout"}
        </button>
        <div id="keys">
          {devices.length > 0 &&
            shortcuts.map((s) => (
              <button
                key={s.id}
                aria-pressed={panel?.kind === "shortcut" && panel.id === s.id}
                onClick={() => (editing ? open({ kind: "shortcut", id: s.id }) : select(membersOf(get().show, s)))}
              >
                <ShortcutIcon name={s.icon} />
                {s.name}
              </button>
            ))}
          {editing && devices.length > 0 && (
            <button className="tag sq" title="Novo atalho" aria-label="Novo atalho" onClick={newShortcut}><Icon name="shortcut" /></button>
          )}
        </div>
      </div>
      {editing && (
        <div className="bar" id="tools">
          <button className="pri" onClick={startAdding}><Icon name="add" />Dispositivo</button>
          <button onClick={newLine}><Icon name="line" />Linha</button>
          <small>Perto de uma linha, o dispositivo encaixa sozinho.</small>
        </div>
      )}
      <div
        id="stage"
        data-testid="stage"
        className={`${live.blackout ? "dark" : ""} ${fading ? "fading" : ""}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          drag.current = null;
          setLasso(undefined);
          update({ hotLine: null });
        }}
      >
        <svg id="ln" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {lines.map((l) => {
            const ends = { x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2 };
            const current = panel?.kind === "line" && panel.id === l.id;
            return (
              <g key={l.id} className={`${hotLine === l.id ? "hot" : ""} ${current ? "cur" : ""}`}>
                {["a", "b", "c", "z"].map((c) => <line key={c} className={c} data-line={l.id} {...ends} />)}
              </g>
            );
          })}
        </svg>
        {lines.map((l) => {
          const first = l.x1 <= l.x2;
          return (
            <span key={l.id} className="lb" style={{ left: `${first ? l.x1 : l.x2}%`, top: `${first ? l.y1 : l.y2}%` }}>
              {l.name}
            </span>
          );
        })}
        {lines
          .filter((l) => panel?.kind === "line" && panel.id === l.id)
          .flatMap((l) => [
            <div key="1" className="hh" data-end="1" style={{ left: `${l.x1}%`, top: `${l.y1}%` }} />,
            <div key="2" className="hh" data-end="2" style={{ left: `${l.x2}%`, top: `${l.y2}%` }} />,
          ])}
        {devices.map((d) => {
          const [x, y] = place(d, lines);
          const color = visibleColor(d, liveOf(live, d.id));
          const level = visibleLevel(d, live, held, identify);
          return (
            <button
              key={d.id}
              className={`fx ${d.kind}`}
              data-device={d.id}
              data-level={level.toFixed(2)}
              aria-pressed={selected.includes(d.id)}
              aria-label={`${KINDS[d.kind].name} ${d.label}`}
              style={{ left: `${x}%`, top: `${y}%` }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                tap(d.id);
              }}
            >
              <i style={{ background: `radial-gradient(rgba(${color},${can.smoke(d) ? 0.5 : 0.75}),transparent 68%)`, opacity: level }} />
              <DeviceIcon kind={d.kind} color={css(blend([18, 20, 21], color, level))} />
              <span>{d.label}</span>
            </button>
          );
        })}
        {lasso && <div id="lasso" style={{ left: lasso[0], top: lasso[1], width: lasso[2], height: lasso[3] }} />}
        {empty && (
          <div id="empty">
            <b>Seu palco está vazio</b>
            <span className="mut">Adicione os dispositivos para começar a controlar as luzes.</span>
            <div>
              <button className="pri" onClick={startAdding}>Montar meu palco</button>
              <button onClick={loadExample}>Ver com exemplo</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default Stage;
