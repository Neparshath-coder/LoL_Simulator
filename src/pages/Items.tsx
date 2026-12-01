import { useMemo, useState, type ReactNode } from 'react';
import { formatValue, STAT_COLOR, STAT_ROWS, formatNumber, statClass } from '../components/statMeta';
import { itemImageUrl } from '../data/api';
import { useGameData } from '../data/useGameData';
import { deriveGoldValuesReport, goldEfficiency, outdatedStatsOf, type GoldFallbackReason } from '../engine/goldValues';
import { roleLabel } from '../engine/roles';
import type { Item, StatKey } from '../types';

type SortKey = 'name' | 'cost' | 'efficiency' | StatKey;

export function Items() {
  const { items, version } = useGameData();
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [onlyStats, setOnlyStats] = useState(true);
  const [sort, setSort] = useState<SortKey>('name');
  const [desc, setDesc] = useState(false);

  const goldReport = useMemo(() => deriveGoldValuesReport(items), [items]);
  const goldValues = goldReport.values;
  const tags = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort(), [items]);
  const withEff = useMemo(
    () => items.map((item) => ({
      item,
      eff: goldEfficiency(item, goldValues),
      hasStats: STAT_ROWS.some((r) => item.stats[r.key] !== 0),
      outdated: outdatedStatsOf(item, goldReport),
    })),
    [items, goldValues, goldReport],
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = withEff.filter(
      (r) => (!q || r.item.name.toLowerCase().includes(q)) && (!tag || r.item.tags.includes(tag)) && (!onlyStats || r.hasStats),
    );
    const value = (r: (typeof filtered)[number]): number | string => {
      if (sort === 'name') return r.item.name;
      if (sort === 'cost') return r.item.gold.total;
      if (sort === 'efficiency') return r.eff;
      return r.item.stats[sort];
    };
    filtered.sort((a, b) => {
      const va = value(a), vb = value(b);
      const c = typeof va === 'string' ? va.localeCompare(vb as string) : (va as number) - (vb as number);
      return desc ? -c : c;
    });
    return filtered;
  }, [withEff, query, tag, onlyStats, sort, desc]);

  const sortOptions: { value: SortKey; label: string }[] = [
    { value: 'name', label: 'Name' },
    { value: 'cost', label: 'Cost' },
    { value: 'efficiency', label: 'Gold efficiency' },
    ...STAT_ROWS.map((r) => ({ value: r.key as SortKey, label: r.label })),
  ];

  const header = (key: SortKey, label: string) => (
    <th className="sortable" onClick={() => { if (sort === key) setDesc(!desc); else { setSort(key); setDesc(key !== 'name'); } }}>
      {label}{sort === key ? (desc ? ' ▼' : ' ▲') : ''}
    </th>
  );

  return (
    <section>
      <h1>Items</h1>
      {(goldReport.fallbacks.length > 0 || goldReport.approximations.length > 0) && (
        <div className="warning-box" role="alert">
          <strong>Gold efficiency may be inaccurate for patch {version}.</strong> Some reference items used to
          price stats are out of date (renamed or changed by Riot); the code needs updating.
          <ul>
            {goldReport.fallbacks.map((f) => (
              <li key={`f-${f.stat}`}>
                {statLabel(f.stat)}: {REASON_TEXT[f.reason](f.referenceName, version)}; uses fallback value{' '}
                {formatGoldPer(f.stat, f.fallbackValue)}.
              </li>
            ))}
            {goldReport.approximations.map((a) => (
              <li key={`a-${a.stat}`}>
                {statLabel(a.stat)}: approximate ({a.referenceName} price subtracts{' '}
                {a.dependsOn.map(statLabel).join(', ')}
                {a.notDerived.length > 0 ? `, of which ${a.notDerived.map(statLabel).join(', ')} not derived yet (default value used)` : ', which uses an out-of-date value'}); derived value {formatGoldPer(a.stat, a.derivedValue)}.
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="toolbar">
        <input placeholder="Search items" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag filter">
          <option value="">All tags</option>
          {tags.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={sort} onChange={(e) => { setSort(e.target.value as SortKey); setDesc(e.target.value !== 'name'); }} aria-label="Sort by">
          {sortOptions.map((o) => <option key={o.value} value={o.value}>Sort: {o.label}</option>)}
        </select>
        <label><input type="checkbox" checked={onlyStats} onChange={(e) => setOnlyStats(e.target.checked)} /> Only items with stats</label>
        <span className="muted">{rows.length} items</span>
      </div>
      <div className="table-wrap">
        <table className="items-table">
          <thead>
            <tr>
              <th></th>
              {header('name', 'Name')}
              {header('cost', 'Cost')}
              {header('efficiency', 'Efficiency*')}
              <th>Stats</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, eff, outdated }) => (
              <tr key={item.id}>
                <td><img src={itemImageUrl(version!, item.image)} alt="" width={32} height={32} loading="lazy" /></td>
                <td>{item.name}{item.roleLock && <span className="role-badge" title="Unlocked by the role quest">{roleLabel(item.roleLock)}</span>}</td>
                <td className="num">{formatNumber(item.gold.total)}</td>
                <td className="num">
                  {outdated.length > 0 && (
                    <span className="warn-mark" title={`Uses out-of-date gold value for: ${outdated.map(statLabel).join(', ')}`}>⚠ </span>
                  )}
                  {eff > 0 ? `${eff.toFixed(0)}%` : '-'}
                </td>
                <td className="small">{statSummary(item)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        * Efficiency counts stats only (passives and actives are not valued) and only stats with a
        known gold value (attack damage, ability power, armor, magic resist, health, mana, attack
        speed, crit chance, move speed, ability haste).
      </p>
    </section>
  );
}

function statSummary(item: Item): ReactNode {
  return STAT_ROWS.filter((r) => item.stats[r.key] !== 0).map((r, i) => (
    <span key={r.key}>
      {i > 0 ? ', ' : ''}{formatValue(item.stats[r.key], r.format)} <span className={statClass(STAT_COLOR[r.key])}>{r.label.toLowerCase()}</span>
    </span>
  ));
}

const REASON_TEXT: Record<GoldFallbackReason, (name: string, version: string | null | undefined) => string> = {
  'item-missing': (name, v) => `${name} not found in patch ${v}`,
  'stat-missing': (name, v) => `${name} no longer has this stat in patch ${v}`,
  'non-positive': (name, v) => `${name} gives no positive price for this stat in patch ${v}`,
};

function statLabel(key: StatKey): string {
  return STAT_ROWS.find((r) => r.key === key)?.label ?? key;
}

/** Percent stats are shown per 1% (value / 100), like the rest of the UI. */
function formatGoldPer(key: StatKey, value: number): string {
  const isPct = STAT_ROWS.find((r) => r.key === key)?.format === 'pct';
  const shown = isPct ? value / 100 : value;
  return `${formatNumber(shown, shown < 10 ? 2 : 0)} gold per ${isPct ? '1%' : 'point'}`;
}
