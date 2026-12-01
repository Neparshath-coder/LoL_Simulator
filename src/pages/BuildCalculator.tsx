import { useMemo, useState } from 'react';
import { ItemPicker } from '../components/ItemPicker';
import { RunePagePicker } from '../components/RunePagePicker';
import { StacksPanel } from '../components/StacksPanel';
import { RolePicker } from '../components/RolePicker';
import { LevelSlider } from '../components/LevelSlider';
import { formatNumber, formatValue, STAT_COLOR, STAT_ROWS, statClass } from '../components/statMeta';
import { championImageUrl, itemImageUrl, runeIconUrl } from '../data/api';
import { useGameData } from '../data/useGameData';
import { calculateBuild } from '../engine/build';
import { canPickItem, maxLevelForRole, pickItem, rearrangeSlotsForRole } from '../engine/roles';
import { adaptiveType, emptyRunePage, findRune } from '../engine/runes';
import { emptyStackInputs, stackableRunes } from '../engine/stacks';
import { STAT_KEYS } from '../engine/stats';
import type { Item, Role } from '../types';

const SLOTS = 6;
/** Bot role: index of the extra boots slot. */
const BOOTS_SLOT = 6;
const isBoots = (i: Item) => i.tags.includes('Boots');

export function BuildCalculator() {
  const { champions, items, runeTrees, roleQuests, version } = useGameData();
  const [champName, setChampName] = useState('');
  const [level, setLevel] = useState(11);
  const [slots, setSlots] = useState<(Item | null)[]>(Array(SLOTS + 1).fill(null));
  const [role, setRole] = useState<Role>('none');
  const [inJungle, setInJungle] = useState(false);
  const [runePage, setRunePage] = useState(emptyRunePage);
  const [stackInputs, setStackInputs] = useState(emptyStackInputs);
  const [pickerFor, setPickerFor] = useState<number | null>(null);

  const champion = champions.find((c) => c.name.toLowerCase() === champName.trim().toLowerCase());
  const visibleSlots = role === 'bot' ? slots : slots.slice(0, SLOTS);
  const chosen = visibleSlots.filter((s): s is Item => s !== null);
  const usableItems = useMemo(() => items.filter((i) => canPickItem(i, role)), [items, role]);
  const bootItems = useMemo(() => usableItems.filter(isBoots), [usableItems]);
  const mainItemsBot = useMemo(() => usableItems.filter((i) => !isBoots(i)), [usableItems]);
  const maxLevel = maxLevelForRole(role);
  const result = useMemo(
    () => (champion ? calculateBuild(champion, level, chosen, runePage, { inputs: stackInputs, runeTrees }, { role, midBonusPercent: roleQuests.midBonusPercent, inJungle }) : null),
    [champion, level, slots, role, inJungle, roleQuests, runePage, stackInputs, runeTrees],
  );

  const showRunes = result ? STAT_KEYS.some((k) => result.runes[k] !== 0) : false;
  const showRole = result ? STAT_KEYS.some((k) => result.role[k] !== 0) : false;
  const showStacks = result ? STAT_KEYS.some((k) => result.stacks[k] !== 0) : false;
  const sliders = useMemo(() => stackableRunes(runePage, runeTrees), [runePage, runeTrees]);
  const keystone = findRune(runeTrees, runePage.keystoneId);

  const changeRole = (next: Role) => {
    setRole(next);
    setLevel((l) => Math.min(l, maxLevelForRole(next)));
    setSlots((s) => rearrangeSlotsForRole(s, role, next, SLOTS));
  };

  const setSlot = (i: number, item: Item | null) => setSlots((s) => s.map((x, j) => (j === i ? item : x)));

  /** Picks an item; a role trigger item (with role None) also switches the role, computed from one snapshot. */
  const pick = (i: number, item: Item) => {
    const r = pickItem(slots, i, item, role, SLOTS);
    setSlots(r.slots);
    if (r.role !== role) {
      setRole(r.role);
      setLevel((l) => Math.min(l, maxLevelForRole(r.role)));
    }
  };

  return (
    <section>
      <h1>Build calculator</h1>
      <div className="toolbar">
        <input list="champ-list" placeholder="Champion (type to search)" value={champName} onChange={(e) => setChampName(e.target.value)} />
        <datalist id="champ-list">{champions.map((c) => <option key={c.id} value={c.name} />)}</datalist>
        {champion && <img src={championImageUrl(version!, champion.image)} alt="" width={40} height={40} />}
        <LevelSlider level={level} onChange={setLevel} max={maxLevel} />
      </div>

      <RolePicker role={role} onRoleChange={changeRole} inJungle={inJungle} onInJungleChange={setInJungle} quests={roleQuests} />

      <div className="slots">
        {(role === 'bot' ? slots : slots.slice(0, SLOTS)).map((item, i) => (
          <div key={i} className="slot">
            <button className="slot-btn" onClick={() => setPickerFor(i)} title={item ? item.name : 'Choose item'}>
              {item ? <img src={itemImageUrl(version!, item.image)} alt={item.name} width={48} height={48} /> : <span>+</span>}
            </button>
            <span className="small">{item ? item.name : i === BOOTS_SLOT ? 'Boots' : 'Empty'}</span>
            {item && <button className="link" onClick={() => setSlot(i, null)}>Clear</button>}
          </div>
        ))}
      </div>
      {pickerFor !== null && (
        <ItemPicker
          items={pickerFor === BOOTS_SLOT ? bootItems : role === 'bot' ? mainItemsBot : usableItems}
          version={version!}
          onClose={() => setPickerFor(null)}
          onPick={(item) => { pick(pickerFor, item); setPickerFor(null); }}
        />
      )}

      <RunePagePicker
        runeTrees={runeTrees}
        page={runePage}
        onChange={setRunePage}
        context={champion && result ? { championName: champion.name, level: result.level, total: result.total, base: result.base, adaptive: adaptiveType(champion, result.items) } : null}
      />

      <StacksPanel inputs={stackInputs} onChange={setStackInputs} sliders={sliders} effects={result?.stackEffects ?? []} />

      {!champion && <p className="muted">Pick a champion to see the stats{champName ? ' (no champion matches that name)' : ''}.</p>}

      {result && (
        <>
          <div className="panels">
            <table className="stat-table">
              <thead><tr><th>Stat</th><th>Base (lvl {result.level})</th><th>From items</th>{showRole && <th>From role</th>}{showRunes && <th>From runes</th>}{showStacks && <th>From stacks</th>}<th>Total</th></tr></thead>
              <tbody>
                {STAT_ROWS.filter((r) => result.base[r.key] !== 0 || result.items[r.key] !== 0 || result.runes[r.key] !== 0 || result.stacks[r.key] !== 0 || result.role[r.key] !== 0 || result.total[r.key] !== 0).map((r) => (
                  <tr key={r.key}>
                    <td className={statClass(STAT_COLOR[r.key])}>{r.label}</td>
                    <td className="num">{formatValue(result.base[r.key], r.format)}</td>
                    <td className="num">{result.items[r.key] === 0 ? '-' : formatValue(result.items[r.key], r.format)}</td>
                    {showRole && <td className="num">{result.role[r.key] === 0 ? '-' : formatValue(result.role[r.key], r.format)}</td>}
                    {showRunes && <td className="num">{result.runes[r.key] === 0 ? '-' : formatValue(result.runes[r.key], r.format)}</td>}
                    {showStacks && <td className="num">{result.stacks[r.key] === 0 ? '-' : formatValue(result.stacks[r.key], r.format)}</td>}
                    <td className="num strong">{formatValue(result.total[r.key], r.format)}</td>
                  </tr>
                ))}
                <tr>
                  <td className={statClass('as')}>Attack speed (attacks/s, approx.)</td>
                  <td className="num">{formatNumber(result.baseAttackSpeed, 3)}</td>
                  <td className="num">-</td>
                  {showRole && <td className="num">-</td>}
                  {showRunes && <td className="num">-</td>}
                  {showStacks && <td className="num">-</td>}
                  <td className="num strong">
                    {formatNumber(result.attackSpeed, 3)}
                    {result.attackSpeedUncapped > result.attackSpeed && <span className="muted small"> (capped, {formatNumber(result.attackSpeedUncapped, 2)})</span>}
                  </td>
                </tr>
              </tbody>
            </table>

            <aside className="metrics">
              {keystone && (
                <div className="keystone-summary">
                  <img src={runeIconUrl(keystone.icon)} alt="" width={40} height={40} />
                  <span><span className="muted small">Keystone</span><br /><strong>{keystone.name}</strong></span>
                </div>
              )}
              <h2>Derived</h2>
              <dl>
                <dt>Effective HP (physical)</dt><dd>{formatNumber(result.derived.ehpPhysical)}</dd>
                <dt>Effective HP (magic)</dt><dd>{formatNumber(result.derived.ehpMagic)}</dd>
                <dt>Physical damage reduction</dt><dd>{(result.derived.damageReductionPhysical * 100).toFixed(1)}%</dd>
                <dt>Magic damage reduction</dt><dd>{(result.derived.damageReductionMagic * 100).toFixed(1)}%</dd>
                <dt>Auto-attack DPS</dt><dd>{formatNumber(result.derived.autoAttackDps, 1)}</dd>
                <dt>Total gold</dt><dd>{formatNumber(result.totalGold)}</dd>
              </dl>
              {result.moveSpeedUncapped > result.total.moveSpeed && (
                <p className="muted small">Move speed soft-capped (raw {formatNumber(result.moveSpeedUncapped)}).</p>
              )}
              <p className="muted small">Theoretical values; item passives and actives are not modelled.</p>
              <p className="muted small">Only stat shards, Revitalize and stacking runes (see Stacks) change the numbers; other runes are shown but not modelled.</p>
            </aside>
          </div>
        </>
      )}
    </section>
  );
}
