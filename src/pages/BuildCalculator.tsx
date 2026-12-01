import { useMemo, useState } from 'react';
import { ItemPicker } from '../components/ItemPicker';
import { LevelSlider } from '../components/LevelSlider';
import { formatNumber, formatValue, STAT_ROWS } from '../components/statMeta';
import { championImageUrl, itemImageUrl } from '../data/api';
import { useGameData } from '../data/useGameData';
import { calculateBuild } from '../engine/build';
import type { Item } from '../types';

const SLOTS = 6;

export function BuildCalculator() {
  const { champions, items, version } = useGameData();
  const [champName, setChampName] = useState('');
  const [level, setLevel] = useState(11);
  const [slots, setSlots] = useState<(Item | null)[]>(Array(SLOTS).fill(null));
  const [pickerFor, setPickerFor] = useState<number | null>(null);

  const champion = champions.find((c) => c.name.toLowerCase() === champName.trim().toLowerCase());
  const chosen = slots.filter((s): s is Item => s !== null);
  const result = useMemo(
    () => (champion ? calculateBuild(champion, level, chosen) : null),
    [champion, level, slots],
  );

  const setSlot = (i: number, item: Item | null) => setSlots((s) => s.map((x, j) => (j === i ? item : x)));

  return (
    <section>
      <h1>Build calculator</h1>
      <div className="toolbar">
        <input list="champ-list" placeholder="Champion (type to search)" value={champName} onChange={(e) => setChampName(e.target.value)} />
        <datalist id="champ-list">{champions.map((c) => <option key={c.id} value={c.name} />)}</datalist>
        {champion && <img src={championImageUrl(version!, champion.image)} alt="" width={40} height={40} />}
        <LevelSlider level={level} onChange={setLevel} />
      </div>

      <div className="slots">
        {slots.map((item, i) => (
          <div key={i} className="slot">
            <button className="slot-btn" onClick={() => setPickerFor(i)} title={item ? item.name : 'Choose item'}>
              {item ? <img src={itemImageUrl(version!, item.image)} alt={item.name} width={48} height={48} /> : <span>+</span>}
            </button>
            <span className="small">{item ? item.name : 'Empty'}</span>
            {item && <button className="link" onClick={() => setSlot(i, null)}>Clear</button>}
          </div>
        ))}
      </div>
      {pickerFor !== null && (
        <ItemPicker
          items={items}
          version={version!}
          onClose={() => setPickerFor(null)}
          onPick={(item) => { setSlot(pickerFor, item); setPickerFor(null); }}
        />
      )}

      {!champion && <p className="muted">Pick a champion to see the stats{champName ? ' (no champion matches that name)' : ''}.</p>}

      {result && (
        <>
          <div className="panels">
            <table className="stat-table">
              <thead><tr><th>Stat</th><th>Base (lvl {result.level})</th><th>From items</th><th>Total</th></tr></thead>
              <tbody>
                {STAT_ROWS.filter((r) => result.base[r.key] !== 0 || result.items[r.key] !== 0 || result.total[r.key] !== 0).map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td className="num">{formatValue(result.base[r.key], r.format)}</td>
                    <td className="num">{result.items[r.key] === 0 ? '-' : formatValue(result.items[r.key], r.format)}</td>
                    <td className="num strong">{formatValue(result.total[r.key], r.format)}</td>
                  </tr>
                ))}
                <tr>
                  <td>Attack speed (attacks/s, approx.)</td>
                  <td className="num">{formatNumber(result.baseAttackSpeed, 3)}</td>
                  <td className="num">-</td>
                  <td className="num strong">
                    {formatNumber(result.attackSpeed, 3)}
                    {result.attackSpeedUncapped > result.attackSpeed && <span className="muted small"> (capped, {formatNumber(result.attackSpeedUncapped, 2)})</span>}
                  </td>
                </tr>
              </tbody>
            </table>

            <aside className="metrics">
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
            </aside>
          </div>
        </>
      )}
    </section>
  );
}
