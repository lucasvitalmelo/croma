import type { JSX } from "react";

// Cor, topo e base de cada facho. O mesmo desenho do ícone, em src-tauri/app-icon.svg.
const BEAMS = [
  ["#ff4256", -26, 14],
  ["#22d67b", 0, 0],
  ["#3f6dff", 26, -14],
] as const;

function Logo(): JSX.Element {
  return (
    <svg id="logo" viewBox="-32 -29 64 58" aria-hidden="true">
      {BEAMS.map(([color, top, base]) => (
        <g key={color}>
          <linearGradient id={`beam${top}`} gradientUnits="userSpaceOnUse" x1={top} y1={-28} x2={base} y2={28}>
            <stop stopColor={color} />
            <stop offset="1" stopColor={color} stopOpacity=".42" />
          </linearGradient>
          <path d={`M${top - 4} -28H${top + 4}L${base + 17} 28H${base - 17}z`} fill={`url(#beam${top})`} />
        </g>
      ))}
    </svg>
  );
}

export default Logo;
