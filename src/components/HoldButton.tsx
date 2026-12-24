import { useEffect, useRef, useState, type JSX, type ReactNode } from "react";
import { hold } from "../lib/store";

interface Props {
  name: string;
  // Dispositivos que acendem (ou soltam fumaça) enquanto o botão está pressionado.
  ids: string[];
  identify?: string;
  className?: string;
  onPress?: () => void;
  label?: string;
  children: ReactNode;
}

function HoldButton({ name, ids, identify, className = "", onPress, label, children }: Props): JSX.Element {
  const [down, setDown] = useState(false);
  const key = useRef(`${name}:${Math.random()}`).current;

  function press(): void {
    setDown(true);
    onPress?.();
    hold(key, ids, identify ?? null);
  }
  function release(): void {
    setDown(false);
    hold(key, null);
  }
  // Se o botão sumir da tela enquanto está pressionado, solta.
  useEffect(() => () => hold(key, null), [key]);

  return (
    <button
      className={`${className} ${down ? "dn" : ""}`}
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        press();
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onBlur={release}
      onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && press()}
      onKeyUp={release}
    >
      {children}
    </button>
  );
}

export default HoldButton;
