import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { itemImageUrl, statIconUrl } from '../data/api';
import {
  STAT_GROUPS, filterItems, groupByTier, matchSelection, passiveText,
} from '../engine/itemFilters';
import type { FilterScope } from '../engine/itemFilters';
import type { Item } from '../types';
import { STAT_ROWS, formatValue, statClass } from './statMeta';

interface Props {
  items: Item[];
  version: string;
  onPick: (item: Item) => void;
  onClose: () => void;
}

const SCOPES: { id: FilterScope; label: string }[] = [
  { id: 'both', label: 'Stats + passives' },
  { id: 'stats', label: 'Stats only' },
  { id: 'passives', label: 'Passives only' },
];

export function ItemPicker({ items, version, onPick, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [scope, setScope] = useState<FilterScope>('both');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [failedIcons, setFailedIcons] = useState<Set<string>>(new Set());

  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const shown = useMemo(
    () => filterItems(items, { query, groupIds, scope }),
    [items, query, groupIds, scope],
  );
  const sections = useMemo(() => groupByTier(shown), [shown]);
  const selectedGroups = useMemo(() => STAT_GROUPS.filter((g) => groupIds.includes(g.id)), [groupIds]);
  const matches = useMemo(
    () => new Map(shown.map((i) => [i.id, matchSelection(i, selectedGroups, scope)])),
    [shown, selectedGroups, scope],
  );
  // Enter picks the first item as displayed (sections are in tier order).
  const first = sections.length > 0 ? sections[0].items[0] : undefined;
  const selected = shown.find((i) => i.id === selectedId) ?? null;
  const selectedMatch = selected ? matches.get(selected.id) : undefined;

  const toggleGroup = (id: string) =>
    setGroupIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal shop" role="dialog" aria-modal="true" aria-label="Pick an item" onClick={(e) => e.stopPropagation()}>
        <div className="toolbar">
          <input
            autoFocus
            placeholder="Search items"
            aria-label="Search items"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && first) onPick(first); }}
          />
          <span className="muted">{shown.length} items</span>
          <button type="button" onClick={onClose}>Close</button>
        </div>
        <div className="shop-body">
          <aside className="shop-side" aria-label="Stat filters">
            <div className="shop-groups">
              {STAT_GROUPS.map((g) => {
                const on = groupIds.includes(g.id);
                const failed = failedIcons.has(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={on}
                    className={`shop-toggle ${statClass(g.color)}${on ? ' on' : ''}`}
                    onClick={() => toggleGroup(g.id)}
                  >
                    {!failed && (
                      <img
                        src={statIconUrl(g.icon)}
                        alt=""
                        width={24}
                        height={24}
                        onError={() => setFailedIcons((prev) => new Set(prev).add(g.id))}
                      />
                    )}
                    <span>{g.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="shop-scope" role="group" aria-label="Search in">
              <span className="muted small">Search in</span>
              {SCOPES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={scope === s.id}
                  className={`shop-scope-btn${scope === s.id ? ' on' : ''}`}
                  onClick={() => setScope(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setGroupIds([])} disabled={groupIds.length === 0}>Clear</button>
          </aside>
          <div className="shop-grid">
            {sections.map((s) => (
              <section key={s.tier}>
                <h3 className="shop-section">{s.label}</h3>
                <div className="shop-items">
                  {s.items.map((i) => (
                    <button
                      key={i.id}
                      type="button"
                      className={`shop-item${selectedId === i.id ? ' selected' : ''}`}
                      title={`${i.name} (${i.gold.total}g)`}
                      aria-pressed={selectedId === i.id}
                      aria-label={`${i.name}, ${i.gold.total} gold${scope === 'both' && matches.get(i.id)?.passiveOnly ? ', matched in passive' : ''}`}
                      onClick={() => setSelectedId(i.id)}
                      onDoubleClick={() => onPick(i)}
                    >
                      <img src={itemImageUrl(version, i.image)} alt={i.name} width={40} height={40} loading="lazy" />
                      <span className="shop-cost">{i.gold.total}</span>
                      {scope === 'both' && matches.get(i.id)?.passiveOnly && (
                        <span className="shop-badge" title="Matched in the passive text" aria-hidden="true">P</span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {shown.length === 0 && <p className="muted">No items match.</p>}
          </div>
          <div className="shop-details">
            {selected ? (
              <>
                <div className="shop-detail-head">
                  <img src={itemImageUrl(version, selected.image)} alt={selected.name} width={48} height={48} />
                  <div>
                    <strong>{selected.name}</strong>
                    <div className="muted">{selected.gold.total}g</div>
                  </div>
                </div>
                <ul className="shop-detail-stats">
                  {STAT_ROWS.filter((r) => selected.stats[r.key] !== 0).map((r) => (
                    <li key={r.key}>{formatValue(selected.stats[r.key], r.format)} {r.label}</li>
                  ))}
                </ul>
                {selected.transformsFrom && (
                  <p className="small muted">
                    Fully stacked {items.find((i) => i.id === selected.transformsFrom)?.name ?? 'tear item'} (transforms at 360 max mana).
                  </p>
                )}
                {passiveText(selected) !== '' && <p className="small">{passiveText(selected)}</p>}
                {selectedMatch && selectedMatch.snippets.length > 0 && (
                  <div className="small muted">
                    Matched in passive:
                    <ul>{selectedMatch.snippets.map((s) => <li key={s}>{s}</li>)}</ul>
                  </div>
                )}
                <button type="button" onClick={() => onPick(selected)}>Add to build</button>
              </>
            ) : (
              <p className="muted">Click an item for details, double-click to add it.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
