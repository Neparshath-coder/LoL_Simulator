import { useMemo, useState, type ReactNode } from 'react';
import { StatFilterSidebar } from '../components/StatFilterSidebar';
import { formatValue, STAT_COLOR, STAT_ROWS, formatNumber, statClass } from '../components/statMeta';
import { itemImageUrl } from '../data/api';
import { useGameData } from '../data/useGameData';
import { STAT_GROUPS, filterItems, matchSelection, type FilterScope } from '../engine/itemFilters';
import { deriveGoldValuesReport, goldEfficiency, goldEfficiencyWithPassives, outdatedStatsOf, type GoldFallbackReason } from '../engine/goldValues';
import { itemOnlyPassiveStats } from '../engine/itemEffects';
import { roleLabel } from '../engine/roles';
import type { Item, StatBlock, StatKey } from '../types';

type SortKey = 'name' | 'cost' | 'efficiency' | 'efficiencyPassive' | StatKey;

export function Items() {
  const { items, version } = useGameData();
  const [query, setQuery] = useState('');
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [scope, setScope] = useState<FilterScope>('both');
  const [onlyStats, setOnlyStats] = useState(true);
  const [sort, setSort] = useState<SortKey>('name');
  const [desc, setDesc] = useState(false);

  const goldReport = useMemo(() => deriveGoldValuesReport(items), [items]);
  const goldValues = goldReport.values;
  const withEff = useMemo(
    () => items.map((item) => {
      const passive = itemOnlyPassiveStats(item);
      return {
      item,
      eff: goldEfficiency(item, goldValues),
      passive,
      effPassive: goldEfficiencyWithPassives(item, passive.stats, goldValues),
      hasStats: STAT_ROWS.some((r) => item.stats[r.key] !== 0),
      outdated: outdatedStatsOf(item, goldReport),
    }; }),
    [items, goldValues, goldReport],
  );

  const filteredIds = useMemo(
    () => new Set(filterItems(items, { query, groupIds, scope }).map((i) => i.id)),
    [items, query, groupIds, scope],
  );
  const selectedGroups = useMemo(() => STAT_GROUPS.filter((g) => groupIds.includes(g.id)), [groupIds]);

  const rows = useMemo(() => {
    const filtered = withEff.filter((r) => filteredIds.has(r.item.id) && (!onlyStats || r.hasStats));
    const value = (r: (typeof filtered)[number]): number | string => {
      if (sort === 'name') return r.item.name;
      if (sort === 'cost') return r.item.gold.total;
      if (sort === 'efficiency') return r.eff;
      if (sort === 'efficiencyPassive') return r.effPassive;
      return r.item.stats[sort];
    };
    filtered.sort((a, b) => {
      const va = value(a), vb = value(b);
      const c = typeof va === 'string' ? va.localeCompare(vb as string) : (va as number) - (vb as number);
      return desc ? -c : c;
    });
    return filtered;
  }, [withEff, filteredIds, onlyStats, sort, desc]);

  const matches = useMemo(
    () => new Map(rows.map((r) => [r.item.id, matchSelection(r.item, selectedGroups, scope)])),
    [rows, selectedGroups, scope],
  );

  const toggleGroup = (id: string) =>
    setGroupIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const sortOptions: { value: SortKey; label: string }[] = [
    { value: 'name', label: 'Name' },
    { value: 'cost', label: 'Cost' },
    { value: 'efficiency', label: 'Gold efficiency' },
    { value: 'efficiencyPassive', label: 'Eff. + passives' },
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
        <select value={sort} onChange={(e) => { setSort(e.target.value as SortKey); setDesc(e.target.value !== 'name'); }} aria-label="Sort by">
          {sortOptions.map((o) => <option key={o.value} value={o.value}>Sort: {o.label}</option>)}
        </select>
        <label><input type="checkbox" checked={onlyStats} onChange={(e) => setOnlyStats(e.target.checked)} /> Only items with stats</label>
        <span className="muted">{rows.length} items</span>
      </div>
      <div className="items-layout">
      <StatFilterSidebar
        className="items-side"
        groupIds={groupIds}
        onToggle={toggleGroup}
        onClear={() => setGroupIds([])}
        scope={scope}
        onScope={setScope}
      />
      <div className="table-wrap">
        <table className="items-table">
          <thead>
            <tr>
              <th></th>
              {header('name', 'Name')}
              {header('cost', 'Cost')}
              {header('efficiency', 'Efficiency*')}
              {header('efficiencyPassive', 'Eff. + passives*')}
              <th>Stats</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, eff, effPassive, passive, outdated }) => (
              <tr key={item.id}>
                <td><img src={itemImageUrl(version!, item.image)} alt="" width={32} height={32} loading="lazy" /></td>
                <td>{item.name}{scope === 'both' && matches.get(item.id)?.passiveOnly && (
                  <span className="items-passive-badge" title={`Matched in the passive: ${matches.get(item.id)!.snippets.join(' / ')}`}>P<span className="visually-hidden"> matched in passive</span></span>
                )}{item.roleLock && <span className="role-badge" title="Unlocked by the role quest">{roleLabel(item.roleLock)}</span>}</td>
                <td className="num">{formatNumber(item.gold.total)}</td>
                <td className="num">
                  {outdated.length > 0 && (
                    <span className="warn-mark" title={`Uses out-of-date gold value for: ${outdated.map(statLabel).join(', ')}`}>⚠ </span>
                  )}
                  {eff > 0 ? `${eff.toFixed(0)}%` : '-'}
                </td>
                <td className="num">{effPassive > 0 ? `${effPassive.toFixed(0)}%` : '-'}</td>
                <td className="small">{statSummary(item, passive)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>
      <p className="muted small">
        * Efficiency counts stats only (passives and actives are not valued) and only stats with a
        known gold value (attack damage, ability power, armor, magic resist, health, mana, attack
        speed, crit chance, move speed, ability haste). "Eff. + passives" also counts the permanent
        item-only passive stats (fully stacked Manaflow and Rod of Ages); regen and basic / ultimate /
        summoner spell haste have no gold value.
      </p>
    </section>
  );
}

function statSummary(item: Item, passive: { stats: StatBlock; stacked: StatBlock }): ReactNode {
  const normal = STAT_ROWS.filter((r) => item.stats[r.key] !== 0).map((r) => (
    <span key={r.key}>
      {formatValue(item.stats[r.key], r.format)} <span className={statClass(STAT_COLOR[r.key])}>{r.label.toLowerCase()}</span>
    </span>
  ));
  const passives = STAT_ROWS.filter((r) => passive.stats[r.key] !== 0).map((r) => (
    <span key={`p-${r.key}`}>
      {formatValue(passive.stats[r.key], r.format)} <span className={statClass(STAT_COLOR[r.key])}>{r.label.toLowerCase()}</span>{' '}
      <span className="muted">{passive.stacked[r.key] !== 0 ? '(passive, stacked)' : '(passive)'}</span>
    </span>
  ));
  return [...normal, ...passives].flatMap((n, i) => (i > 0 ? [', ', n] : [n]));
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
