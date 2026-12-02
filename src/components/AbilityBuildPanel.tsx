import { useMemo } from 'react';
import type { ChampionAbilitiesState } from '../data/abilities';
import type { AbilityContext } from '../engine/abilities';
import { validateRanks } from '../engine/abilities';
import { RANKED_SLOTS, slotMaxRanks, type RankedSlot } from '../engine/abilityView';
import { AbilityList } from './AbilityList';
import { NumberField } from './NumberField';

export interface AbilityTargetState {
  armor: number;
  magicResist: number;
  maxHp: number;
  /** Percent 0..100 (the engine takes a fraction). */
  currentHpPercent: number;
  stacks: number;
}

export const DEFAULT_TARGET: AbilityTargetState = { armor: 80, magicResist: 50, maxHp: 2500, currentHpPercent: 100, stacks: 1 };

interface Props {
  state: ChampionAbilitiesState;
  version: string;
  level: number;
  ctx: AbilityContext;
  ranks: Record<RankedSlot, number>;
  onRanksChange: (r: Record<RankedSlot, number>) => void;
  target: AbilityTargetState;
  onTargetChange: (t: AbilityTargetState) => void;
  checkedBuffs: ReadonlySet<string>;
  onToggleBuff: (key: string, on: boolean) => void;
}

export function AbilityBuildPanel(p: Props) {
  const maxRanks = useMemo(() => slotMaxRanks(p.state.data?.abilities ?? []), [p.state.data]);
  const slots = RANKED_SLOTS.filter((s) => maxRanks[s] !== undefined);
  const warnings = validateRanks(slots.map((s) => ({ slot: s, rank: p.ranks[s], maxRank: maxRanks[s]! })), p.level);
  const setTarget = (patch: Partial<AbilityTargetState>) => p.onTargetChange({ ...p.target, ...patch });
  return (
    <section className="abilities-panel">
      <h2>Abilities</h2>
      {p.state.status === 'ready' && (
        <>
          <div className="ability-inputs">
            <fieldset>
              <legend>Ability ranks</legend>
              {slots.map((s) => (
                <label key={s}>{s}{' '}
                  <NumberField min={0} max={maxRanks[s]} integer value={p.ranks[s]} onCommit={(n) => p.onRanksChange({ ...p.ranks, [s]: n })} />
                  <span className="muted small"> / {maxRanks[s]}</span>
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Target</legend>
              <label>Armor <NumberField min={-100} step={5} value={p.target.armor} onCommit={(n) => setTarget({ armor: n })} /></label>
              <label>Magic resist <NumberField min={-100} step={5} value={p.target.magicResist} onCommit={(n) => setTarget({ magicResist: n })} /></label>
              <label>Max HP <NumberField min={1} step={100} value={p.target.maxHp} onCommit={(n) => setTarget({ maxHp: n })} /></label>
              <label>Current HP % <NumberField min={0} max={100} clamp step={5} value={p.target.currentHpPercent} onCommit={(n) => setTarget({ currentHpPercent: n })} /></label>
            </fieldset>
            <fieldset>
              <legend>Buff stacks</legend>
              <label title="Stack counter for per-stack values (Twitch E, Varus W, Garen W, ...)">Stacks <NumberField min={0} integer value={p.target.stacks} onCommit={(n) => setTarget({ stacks: n })} /></label>
            </fieldset>
          </div>
          {warnings.length > 0 && (
            <ul className="warning-box">
              {warnings.map((w, i) => (<li key={i}>{w.message}</li>))}
            </ul>
          )}
        </>
      )}
      <AbilityList state={p.state} version={p.version} ctx={p.ctx} ranks={p.ranks} checkedBuffs={p.checkedBuffs} onToggleBuff={p.onToggleBuff} />
      {p.state.status === 'ready' && (
        <p className="muted small">
          Values use the build's final stats and the ranks above (rank 0 = not learned). Checked self-buffs are added to the stat table in the From abilities column;
          they are computed from the stats without ability buffs. Damage after resistances uses the build's lethality and penetration against the target.
        </p>
      )}
    </section>
  );
}
