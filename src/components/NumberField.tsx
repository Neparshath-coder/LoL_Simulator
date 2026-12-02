import { useEffect, useState } from 'react';

interface Props {
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Round down to a whole number. */
  integer?: boolean;
  /** Also clamp to `max` (otherwise only `min` is enforced, like the rank inputs that warn instead of block). */
  clamp?: boolean;
}

/** Number input that keeps what is typed (empty, a lone "-") and only commits valid numbers; blur restores the committed value. */
export function NumberField({ value, onCommit, min, max, step, integer, clamp }: Props) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((t) => (t.trim() !== '' && Number.isFinite(Number(t)) && Number(t) === value ? t : String(value)));
  }, [value]);
  const change = (raw: string) => {
    setText(raw);
    if (raw.trim() === '' || !Number.isFinite(Number(raw))) return;
    let n = Number(raw);
    if (integer) n = Math.floor(n);
    if (min !== undefined) n = Math.max(min, n);
    if (clamp && max !== undefined) n = Math.min(max, n);
    onCommit(n);
  };
  return <input type="number" min={min} max={max} step={step} value={text} onChange={(e) => change(e.target.value)} onBlur={() => setText(String(value))} />;
}
