import { useState } from 'react';
import { abilityIconUrl, patchFolderOf, type ChampionAbilitiesState } from '../data/abilities';
import type { AbilityContext } from '../engine/abilities';
import {
  abilityDescription, abilityRows, groupBySlot, SLOT_NAME, weaponAttackRows,
  type ViewInput, type ViewPart, type ViewRow,
} from '../engine/abilityView';
import type { Ability } from '../types';

interface Props {
  state: ChampionAbilitiesState;
  version: string;
  /** Evaluation context: base stats at the level (Champions page) or the build's final stats (Build Calculator). */
  ctx: AbilityContext;
  /** Build Calculator: rank per slot. Undefined = overview of all ranks. */
  ranks?: Partial<Record<'Q' | 'W' | 'E' | 'R', number>>;
  /** Build Calculator: checked self-buffs (`buffKey`). */
  checkedBuffs?: ReadonlySet<string>;
  onToggleBuff?: (key: string, on: boolean) => void;
}

function Part({ p }: { p: ViewPart }) {
  const cls = ['ab-part', p.tone ? `tone-${p.tone}` : '', p.unparsed ? 'unparsed' : '', p.inferred ? 'inferred' : ''].filter(Boolean).join(' ');
  return (
    <span className={cls} title={p.title}>
      {p.text}
      {p.unparsed && <span className="ab-flag"> unparsed</span>}
    </span>
  );
}

function RowsTable({ rows, checked, onToggle }: { rows: ViewRow[]; checked?: ReadonlySet<string>; onToggle?: (key: string, on: boolean) => void }) {
  if (rows.length === 0) return null;
  return (
    <div className="table-wrap">
      <table className="ability-table">
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={`ab-${r.group}`}>
              <th scope="row">{r.label}</th>
              <td>
                {r.parts.map((p, i) => (<span key={i}><Part p={p} />{' '}</span>))}
                {r.buffId && onToggle && (
                  <label className="check ab-buff-check">
                    <input type="checkbox" checked={checked?.has(r.buffId) ?? false} onChange={(e) => onToggle(r.buffId!, e.target.checked)} /> add to stats
                  </label>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AbilityCard({ ability, props }: { ability: Ability; props: Props }) {
  const { data } = props.state;
  const [open, setOpen] = useState(false);
  const rank = props.ranks && ability.slot !== 'P' ? props.ranks[ability.slot] ?? 0 : props.ranks ? 1 : undefined;
  const input: ViewInput = { ctx: props.ctx, rank };
  const icon = data ? abilityIconUrl(props.version, data.patchFolder, ability.icon) : null;
  const text = abilityDescription(ability);
  const weapon = ability.weaponAttack;
  const weaponRows = weapon ? weaponAttackRows(ability, input) : [];
  return (
    <>
      {weapon && (
        <div className="ability-card weapon-attack">
          <div className="ability-head">
            <div>
              <strong>{weapon.name}</strong> <span className="muted small">auto attack{ability.group ? ` (${ability.group})` : ''}</span>
              {weapon.description && <p className="ability-desc muted small">{weapon.description}</p>}
            </div>
          </div>
          <RowsTable rows={weaponRows} />
        </div>
      )}
      <div className="ability-card">
        <div className="ability-head">
          {icon ? <img src={icon} alt="" width={48} height={48} loading="lazy" /> : <span className="ability-noicon" aria-hidden="true">{ability.slot}</span>}
          <div>
            <strong>{ability.name}</strong>{' '}
            <span className="ability-slot">{ability.slot}</span>
            {ability.group && <span className="ability-group">{ability.group}</span>}
            {ability.unparsedCount > 0 && <span className="ab-flag" title="Some values could not be parsed and are shown raw."> {ability.unparsedCount} unparsed</span>}
            {rank !== undefined && ability.slot !== 'P' && <span className="muted small"> rank {rank}</span>}
          </div>
        </div>
        {text && (
          <p className={`ability-desc muted small${open ? '' : ' clamp'}`} onClick={() => setOpen(!open)} title="Click to expand">{text}</p>
        )}
        <RowsTable rows={abilityRows(ability, input)} checked={props.checkedBuffs} onToggle={props.onToggleBuff} />
      </div>
    </>
  );
}

/** Abilities grouped by slot P / Q / W / E / R, with all forms; shared by the Champions page and the Build Calculator. */
export function AbilityList(props: Props) {
  const { state } = props;
  if (state.status === 'idle') return null;
  if (state.status === 'loading') return <p className="muted" role="status">Loading abilities...</p>;
  if (state.status === 'error') {
    return (
      <div className="warning-box" role="alert">
        <p>Could not load the abilities: {state.error}</p>
        <button type="button" onClick={state.retry}>Retry</button>
      </div>
    );
  }
  const data = state.data!;
  const patchDiffers = data.patchFolder !== patchFolderOf(data.version);
  return (
    <div className="ability-list">
      {patchDiffers && (
        <p className="muted small">Ability numbers come from Community Dragon patch <strong>{data.patchFolder}</strong> (Data Dragon version {data.version}).</p>
      )}
      {groupBySlot(data.abilities).map((g) => (
        <div key={g.slot} className="ability-slot-group">
          <h3>{SLOT_NAME[g.slot]}</h3>
          {g.abilities.map((a) => (<AbilityCard key={a.id} ability={a} props={props} />))}
        </div>
      ))}
    </div>
  );
}
