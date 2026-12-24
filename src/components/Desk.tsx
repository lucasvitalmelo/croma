import { useRef, type CSSProperties, type JSX, type KeyboardEvent, type PointerEvent } from "react";
import { can, css, liveOf, visibleColor } from "../lib/rules";
import { change, get, moveStrips, newControl, open, select, snap, stripId, stripLevel, stripMembers, toggle, useStore, type Strip } from "../lib/store";
import type { Control } from "../lib/types";
import HoldButton from "./HoldButton";
import Icon from "./Icon";

const STEPS: Record<string, number> = { ArrowUp: 0.01, ArrowDown: -0.01, PageUp: 0.1, PageDown: -0.1, Home: -1, End: 1 };

// Mover um dispositivo selecionado move todos os selecionados, mantendo a diferença entre eles.
function linked(strip: Strip): Strip[] {
  const { show, selected } = get();
  if ("control" in strip || !selected.includes(strip.device.id)) return [strip];
  return show.devices.filter((d) => selected.includes(d.id)).map((device) => ({ device }));
}

function StripView({ strip, order }: { strip: Strip; order: number }): JSX.Element {
  const { show, live, selected, editing, panel } = useStore();
  const id = stripId(strip);
  const current = panel?.kind === "control" && panel.id === id;
  const start = useRef<{ y: number; levels: [Strip, number][] } | null>(null);
  const reorder = useRef<"no" | "ready" | "moving">("no");
  // Soltar um arrasto também dispara o clique, que não pode fechar o painel.
  const dragged = useRef(false);
  const control = "control" in strip ? strip.control : null;
  const name = "control" in strip ? strip.control.name : strip.device.label;
  const members = show.devices.filter((d) => stripMembers(strip).includes(d.id));
  const percent = Math.round(stripLevel(strip) * 100);
  const smoke = members.length > 0 && members.every(can.smoke);
  const color = control?.master ? "#f1f1ee" : members[0] ? css(visibleColor(members[0], liveOf(live, members[0].id))) : "#555";
  const describe = control?.master ? "Luzes" : members.length ? `${members.length} ${members.length > 1 ? "dispositivos" : "dispositivo"}` : "Vazio";

  function drag(e: PointerEvent<HTMLDivElement>): void {
    if (!start.current) return;
    const delta = (start.current.y - e.clientY) / (e.currentTarget.clientHeight - 24);
    moveStrips(start.current.levels.map(([s, level]) => [s, level + delta]));
  }

  function key(e: KeyboardEvent): void {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    moveStrips(linked(strip).map((s) => [s, stripLevel(s) + step]));
  }

  function tapName(): void {
    if (control && editing) {
      if (!dragged.current) toggleEdit();
      else if (!current) open({ kind: "control", id });
      dragged.current = false;
    } else if (control) select(control.devices);
    else toggle(id);
  }

  function toggleEdit(): void {
    open(current ? null : { kind: "control", id });
  }

  // Arrastar o nome, na edição, troca o controle de lugar.
  function dragName(e: PointerEvent): void {
    if (reorder.current === "no" || !control) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".st");
    const { controls } = get().show;
    const target = controls.find((c) => c.id !== id && c.id === over?.dataset.strip && c.fixed === control.fixed);
    if (!over || !target) return;
    const box = over.getBoundingClientRect();
    const after = e.clientX > box.left + box.width / 2;
    const group = controls.filter((c) => c.fixed === control.fixed).map((c) => c.id);
    if (group.indexOf(id) - group.indexOf(target.id) === (after ? 1 : -1)) return;
    if (reorder.current === "ready") snap();
    reorder.current = "moving";
    dragged.current = true;
    change((s) => {
      const [moved] = s.controls.splice(s.controls.findIndex((c) => c.id === id), 1);
      s.controls.splice(s.controls.findIndex((c) => c.id === target.id) + (after ? 1 : 0), 0, moved);
    });
  }

  const on = !control && selected.includes(id);
  return (
    <div
      className={`st ${control ? "ctl" : ""} ${current ? "cur" : ""} ${on ? "on" : ""}`}
      data-strip={id}
      style={{ order, "--c": color } as CSSProperties}
    >
      <button
        className="nm"
        onClick={tapName}
        onPointerDown={(e) => {
          if (!control || !editing) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          reorder.current = "ready";
          dragged.current = false;
        }}
        onPointerMove={dragName}
        onPointerUp={() => (reorder.current = "no")}
        onPointerCancel={() => (reorder.current = "no")}
      >
        {name}
      </button>
      {control && <small>{describe}</small>}
      <output>{percent}</output>
      <div
        className="fd"
        role="slider"
        tabIndex={0}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={`Intensidade ${name}`}
        style={{ "--v": percent / 100 } as CSSProperties}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = { y: e.clientY, levels: linked(strip).map((s) => [s, stripLevel(s)]) };
        }}
        onPointerMove={drag}
        onPointerUp={() => (start.current = null)}
        onPointerCancel={() => (start.current = null)}
        onKeyDown={key}
      >
        <b />
      </div>
      {control && editing ? (
        <button aria-label={`Editar ${name}`} aria-pressed={current} onClick={toggleEdit}>Editar</button>
      ) : control?.master ? (
        <button aria-label={`${name} em 100%`} onClick={() => moveStrips([[strip, 1]])}>100%</button>
      ) : (
        <HoldButton name={`flash-${id}`} className="fl" label={`${smoke ? "Soltar" : "Flash"} ${name}`} ids={members.map((d) => d.id)}>
          {control && <Icon name={smoke ? "smoke" : "flash"} />}
          {smoke ? "Soltar" : "Flash"}
        </HoldButton>
      )}
    </div>
  );
}

function Desk(): JSX.Element {
  const { show, editing } = useStore();
  const controls = show.controls.map((control, order) => ({ control, order }));
  // Na edição, a ordem na tela vem do CSS: mover o elemento no meio do arrasto o soltaria.
  const listed = editing ? [...controls].sort((a, b) => a.control.id.localeCompare(b.control.id)) : controls;
  const view = ({ control, order }: { control: Control; order: number }) => <StripView key={control.id} strip={{ control }} order={order} />;
  const mine = show.view === "controls";
  return (
    <section id="bSec" aria-label="Intensidades">
      <div className="bar">
        <h2>Intensidade</h2>
        <small>{editing ? "Toque em Editar no controle que quer mudar" : ""}</small>
      </div>
      <div id="bench">
        <div id="strips">
          {mine ? listed.filter(({ control }) => !control.fixed).map(view) : show.devices.map((device, i) => <StripView key={device.id} strip={{ device }} order={i} />)}
          {editing && mine && <button id="new" style={{ order: 999 }} onClick={() => newControl(false)}>+ Novo controle</button>}
          {!editing && mine && show.controls.every((c) => c.fixed) && (
            <div id="none0"><small>Os controles que você criar aparecem aqui.</small></div>
          )}
        </div>
        {(editing || show.controls.some((c) => c.fixed)) && (
          <div id="fixed">
            {listed.filter(({ control }) => control.fixed).map(view)}
            {editing && <button id="newf" style={{ order: 999 }} onClick={() => newControl(true)}>+ Novo fixo</button>}
          </div>
        )}
      </div>
    </section>
  );
}

export default Desk;
