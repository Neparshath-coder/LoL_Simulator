import { useEffect, useRef, useState } from 'react';
import type { Rune } from '../types';
import { MAX_ABSORBED, MAX_GAME_MINUTES, MAX_KDA_COUNT, MAX_OTHER_UNITS, type BuildInputsNeeded, type ConditionInputsNeeded, type StackEffectLine, type StackInputs } from '../engine/stacks';

interface Props {
  inputs: StackInputs;
  onChange: (inputs: StackInputs) => void;
  sliders: { rune: Rune; max: number }[];
  effects: StackEffectLine[];
  /** Condition inputs of the chosen runes (Absolute Focus, Waterwalking, Unflinching, Overgrowth). */
  conditions: ConditionInputsNeeded;
  /** Inputs of the selected champion and of Hubris. */
  needs: BuildInputsNeeded;
}

const toCount = (v: string, max = MAX_KDA_COUNT): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};

/** Number input that may be empty while typing (empty counts as 0 without forcing "0" back). */
function CountInput({ value, onChange, max = MAX_KDA_COUNT }: { value: number; onChange: (n: number) => void; max?: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((t) => (toCount(t, max) === value && t !== '' ? t : t === '' && value === 0 ? t : String(value)));
  }, [value, max]);
  return (
    <input
      type="number" min={0} max={max} step={1} value={text}
      onChange={(e) => { setText(e.target.value); onChange(toCount(e.target.value, max)); }}
      onBlur={() => setText(String(value))}
    />
  );
}

export function StacksPanel({ inputs, onChange, sliders, effects, conditions, needs }: Props) {
  const relevant = sliders.length > 0 || effects.length > 0 || (conditions.aboveHealthThreshold || conditions.inRiver || conditions.crowdControlled || conditions.minionsAbsorbed || needs.hubris || needs.veigar || needs.belveth || needs.sion);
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
        <label>Deaths{' '}
          <CountInput value={inputs.deaths} onChange={(deaths) => onChange({ ...inputs, deaths })} />
        </label>
        <label>Assists{' '}
          <CountInput value={inputs.assists} onChange={(assists) => onChange({ ...inputs, assists })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={inputs.outOfCombat} onChange={(e) => onChange({ ...inputs, outOfCombat: e.target.checked })} /> Out of combat
        </label>
        {needs.hubris && (
          <label className="check">
            <input type="checkbox" checked={inputs.hubrisBuffActive} onChange={(e) => onChange({ ...inputs, hubrisBuffActive: e.target.checked })} /> Hubris buff active (takedown in the last 90 s)
          </label>
        )}
        {needs.veigar && (
          <label>Enemy champions hit by abilities{' '}
            <CountInput value={inputs.veigarSpellHits} max={MAX_ABSORBED} onChange={(veigarSpellHits) => onChange({ ...inputs, veigarSpellHits })} />
          </label>
        )}
        {needs.belveth && (
          <label>Epic monsters{' '}
            <CountInput value={inputs.epicMonsters} onChange={(epicMonsters) => onChange({ ...inputs, epicMonsters })} />
          </label>
        )}
        {needs.largeUnits && (
          <label>Large monsters / large minions{' '}
            <CountInput value={inputs.largeUnits} max={MAX_ABSORBED} onChange={(largeUnits) => onChange({ ...inputs, largeUnits })} />
          </label>
        )}
        {needs.sion && (
          <label>Other minions / monsters killed{' '}
            <CountInput value={inputs.otherUnitsKilled} max={MAX_OTHER_UNITS} onChange={(otherUnitsKilled) => onChange({ ...inputs, otherUnitsKilled })} />
          </label>
        )}
        {conditions.aboveHealthThreshold && (
          <label className="check">
            <input type="checkbox" checked={inputs.aboveHealthThreshold} onChange={(e) => onChange({ ...inputs, aboveHealthThreshold: e.target.checked })} /> {conditions.healthThresholdPercent !== null ? `Above ${conditions.healthThresholdPercent}% health` : 'Above health threshold'}
          </label>
        )}
        {conditions.inRiver && (
          <label className="check">
            <input type="checkbox" checked={inputs.inRiver} onChange={(e) => onChange({ ...inputs, inRiver: e.target.checked })} /> In river
          </label>
        )}
        {conditions.crowdControlled && (
          <label className="check">
            <input type="checkbox" checked={inputs.crowdControlled} onChange={(e) => onChange({ ...inputs, crowdControlled: e.target.checked })} /> Crowd controlled
          </label>
        )}
        {conditions.minionsAbsorbed && (
          <label>Minions/monsters absorbed{' '}
            <CountInput value={inputs.minionsAbsorbed} max={MAX_ABSORBED} onChange={(minionsAbsorbed) => onChange({ ...inputs, minionsAbsorbed })} />
          </label>
        )}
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
              {' '}{e.toggle ? (e.stacks > 0 ? 'active' : 'inactive') : `${e.stacks}${e.maxStacks !== null ? ` / ${e.maxStacks}` : ''} stacks`}: {e.summary}
              {!e.modelled && ' (not modelled)'}
              {e.modelled && e.approx && ' (approx.)'}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">
          Kills and assists feed Relentless Hunter, Ultimate Hunter, Grisly Mementos, Dark Seal, Mejai&apos;s Soulstealer, Gluttonous Greaves,
          Immortal Path, Hubris, Rengar, Veigar, Bel&apos;Veth, Sion and Swain. Deaths reduce the Glory of Dark Seal and Mejai&apos;s; the Hubris buff can be switched off. Gathering Storm follows the game time slider. Conqueror, Lethal Tempo, Manaflow Band and the Legend runes get a slider when chosen. Conditioning and Biscuit Delivery follow the game time; Absolute Focus, Waterwalking, Unflinching and Overgrowth show their own input when chosen.
        </p>
      )}
    </details>
  );
}
