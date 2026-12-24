import { useEffect, useRef, useState, type JSX } from "react";
import { snap } from "../lib/store";

interface TextProps {
  label: string;
  value: string;
  max: number;
  // Cria um passo de desfazer na primeira letra digitada.
  undoable?: boolean;
  onChange: (value: string) => void;
  hideLabel?: boolean;
}

export function TextField({ label, value, max, undoable = true, onChange, hideLabel }: TextProps): JSX.Element {
  const [text, setText] = useState(value);
  const snapped = useRef(false);
  useEffect(() => setText(value), [value]);
  const input = (
    <input
      aria-label={hideLabel ? label : undefined}
      value={text}
      maxLength={max}
      autoComplete="off"
      onFocus={() => (snapped.current = false)}
      onBlur={() => setText(value)}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        if (!next.trim() || next.trim() === value) return;
        if (undoable && !snapped.current) snap();
        snapped.current = true;
        onChange(next.trim());
      }}
    />
  );
  return hideLabel ? input : <label>{label}{input}</label>;
}

interface NumberProps {
  label: string;
  value: number;
  min: number;
  max: number;
  undoable?: boolean;
  // Texto do problema, ou vazio se o valor serve. Só valores que servem são aplicados.
  check?: (value: number) => string;
  onChange: (value: number) => void;
}

export function NumberField({ label, value, min, max, undoable = true, check, onChange }: NumberProps): JSX.Element {
  const [text, setText] = useState(String(value));
  const [problem, setProblem] = useState("");
  const snapped = useRef(false);
  useEffect(() => {
    setText(String(value));
    setProblem("");
  }, [value]);
  return (
    <label>
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        aria-invalid={!!problem}
        onFocus={() => (snapped.current = false)}
        onChange={(e) => {
          setText(e.target.value);
          const next = Number(e.target.value);
          const wrong =
            e.target.value === "" || !Number.isInteger(next) || next < min || next > max
              ? `Use um número de ${min} a ${max}.`
              : (check?.(next) ?? "");
          setProblem(wrong);
          if (wrong || next === value) return;
          if (undoable && !snapped.current) snap();
          snapped.current = true;
          onChange(next);
        }}
      />
      {problem && <span className="err" role="alert">{problem}</span>}
    </label>
  );
}

interface SelectProps {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
  hideLabel?: boolean;
}

export function SelectField({ label, value, options, onChange, hideLabel }: SelectProps): JSX.Element {
  const select = (
    <select aria-label={hideLabel ? label : undefined} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([key, name]) => (
        <option key={key} value={key}>{name}</option>
      ))}
    </select>
  );
  return hideLabel ? select : <label>{label}{select}</label>;
}
