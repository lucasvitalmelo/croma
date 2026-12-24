import type { JSX } from "react";
import type { Kind } from "../lib/types";

// "b" é o corpo do aparelho e "z" é a lente, que recebe a cor e a intensidade.
const SHAPES: Record<Kind, JSX.Element> = {
  par: (
    <>
      <path d="M5 22V9a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v13M21 5V2" />
      <circle className="b" cx="21" cy="23" r="16" />
      <circle className="z" cx="21" cy="23" r="11" />
    </>
  ),
  bar: (
    <>
      <path d="M16 11V5M58 11V5" />
      <rect className="b" x="2" y="11" width="70" height="20" rx="4" />
      {[6, 16.6, 27.2, 37.8, 48.4, 59].map((x) => <rect key={x} className="z" x={x} y="15" width="9" height="12" rx="2" />)}
    </>
  ),
  spot: (
    <>
      <path className="b" d="M12 11L8 2h26l-4 9zM12 31l-4 9h26l-4-9zM11 12L2 8v26l9-4zM31 12l9-4v26l-9-4z" />
      <rect className="b" x="11" y="11" width="20" height="20" rx="2" />
      <circle className="z" cx="21" cy="21" r="7.5" />
    </>
  ),
  beam: (
    <>
      <path d="M10 9v13M32 9v13" />
      <path className="b" d="M12 4h18v3a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2z" />
      <path className="b" d="M14 31h14l-2-17H16z" />
      <ellipse className="z" cx="21" cy="32" rx="7.5" ry="3.5" />
      <path d="M15 37l-1 3M27 37l1 3M10 18h5M27 18h5" />
    </>
  ),
  moving: (
    <>
      <path d="M5 33V17M37 33V17M5 33h32" />
      <path className="b" d="M12 38h18v-3a2 2 0 0 0-2-2H14a2 2 0 0 0-2 2z" />
      <circle className="b" cx="21" cy="17" r="14" />
      {[[16.5, 12.5], [25.5, 12.5], [16.5, 21.5], [25.5, 21.5]].map(([x, y]) => <circle key={`${x} ${y}`} className="z" cx={x} cy={y} r="3.8" />)}
    </>
  ),
  strobe: (
    <>
      <path d="M8 9V4h26v5" />
      <rect className="b" x="2" y="9" width="38" height="26" rx="3" />
      <rect className="z" x="6.5" y="13.5" width="29" height="17" rx="1.5" />
      <path d="M23 15l-6 8h7l-5 6" />
    </>
  ),
  smoke: (
    <>
      <rect className="b" x="2" y="22" width="24" height="16" rx="3" />
      <path className="b" d="M26 26h5v7h-5" />
      <path d="M8 22v-4h11v4M7 33h7" />
      <path className="z" d="M24 17a4.5 4.5 0 0 1 1-8.8A6 6 0 0 1 36 8a4.6 4.6 0 0 1 1 9z" />
    </>
  ),
  other: (
    <>
      <rect className="b" x="5" y="5" width="32" height="32" rx="8" strokeDasharray="5 4" />
      <circle className="z" cx="21" cy="21" r="8" />
    </>
  ),
};

function DeviceIcon({ kind, color }: { kind: Kind; color: string }): JSX.Element {
  return (
    <svg className="dv" viewBox={`0 0 ${kind === "bar" ? 74 : 42} 42`} style={{ fill: color }} aria-hidden="true">
      {SHAPES[kind]}
    </svg>
  );
}

export default DeviceIcon;
