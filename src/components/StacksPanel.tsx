import { useEffect, useRef, useState } from 'react';
import type { Rune } from '../types';
import { MAX_GAME_MINUTES, MAX_KDA_COUNT, type StackEffectLine, type StackInputs } from '../engine/stacks';

interface Props {
  inputs: StackInputs;
  onChange: (inputs: StackInputs) => void;
  sliders: { rune: Rune; max: number }[];
  effects: StackEffectLine[];
}

const toCount = (v: string): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_KDA_COUNT) : 0;
};

/** Number input that may be empty while typing (empty counts as 0 without forcing "0" back). */
function CountInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((t) => (toCount(t) === value && t !== '' ? t : t === '' && value === 0 ? t : String(value)));
  }, [value]);
  return (
    <input
      type="number" min={0} max={MAX_KDA_COUNT} step={1} value={text}
      onChange={(e) => { setText(e.target.value); onChange(toCount(e.target.value)); }}
      onBlur={() => setText(String(value))}
    />
  );
}

export function StacksPanel({ inputs, onChange, sliders, effects }: Props) {
  const relevant = sliders.length > 0 || effects.length > 0;
  const [open, setOpen] = useState(relevant);
  const wasRelevant = useRef(relevant);
  useEffect(() => {
    if (relevant && !wasRelevant.current) setOpen(true);
    wasRelevant.current = relevant;
  }, [relevant]);
  return (
    <details className="stacks-panel" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Stacks</summary>
      <label className="stack-slider">
        <span>Game time <strong>{inputs.minutes} min</strong></span>
        <input
          type="range" min={0} max={MAX_GAME_MINUTES} step={1} value={inputs.minutes}
          onChange={(e) => onChange({ ...inputs, minutes: Number(e.target.value) })}
        />
      </label>
      <div className="stacks-inputs">
        <label>Kills{' '}
          <CountInput value={inputs.kills} onChange={(kills) => onChange({ ...inputs, kills })} />
        </label>
        <label>Assists{' '}
          <CountInput value={inputs.assists} onChange={(assists) => onChange({ ...inputs, assists })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={inputs.outOfCombat} onChange={(e) => onChange({ ...inputs, outOfCombat: e.target.checked })} /> Out of combat
        </label>
      </div>
      {sliders.map(({ rune, max }) => {
        const value = Math.min(max, inputs.runeStacks[rune.id] ?? 0);
        return (
          <label key={rune.id} className="stack-slider">
            <span>{rune.name} <strong>{value} / {max}</strong></span>
            <input
              type="range" min={0} max={max} step={1} value={value}
              onChange={(e) => onChange({ ...inputs, runeStacks: { ...inputs.runeStacks, [rune.id]: Number(e.target.value) } })}
            />
          </label>
        );
      })}
      {effects.length > 0 ? (
        <ul className="stack-effects">
          {effects.map((e) => (
            <li key={`${e.source}-${e.name}`} className={e.modelled ? '' : 'muted'}>
              <strong>{e.name}</strong>
              {' '}{e.stacks}{e.maxStacks !== null ? ` / ${e.maxStacks}` : ''} stacks: {e.summary}
              {!e.modelled && ' (not modelled)'}
              {e.modelled && e.approx && ' (approx.)'}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">
          Kills and assists feed Relentless Hunter, Ultimate Hunter, Grisly Mementos, Dark Seal, Mejai&apos;s Soulstealer, Gluttonous Greaves,
          Immortal Path, Hubris, Rengar, Veigar, Bel&apos;Veth and Swain. Gathering Storm follows the game time slider. Conqueror, Lethal Tempo and the Legend runes get a slider when chosen.
        </p>
      )}
    </details>
  );
}
