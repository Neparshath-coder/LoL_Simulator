import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { itemImageUrl } from '../data/api';
import {
  STAT_GROUPS, bestMatch, filterItems, groupByTier, matchSelection, passiveText,
} from '../engine/itemFilters';
import type { FilterScope } from '../engine/itemFilters';
import type { Item } from '../types';
import { StatFilterSidebar } from './StatFilterSidebar';
import { STAT_ROWS, formatValue } from './statMeta';

interface Props {
  items: Item[];
  version: string;
  onPick: (item: Item) => void;
  /** Why an item cannot be added (it stays visible but greyed out), or null when it can. */
  blockReason?: (item: Item) => string | null;
  onClose: () => void;
}

export function ItemPicker({ items, version, onPick, blockReason, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [scope, setScope] = useState<FilterScope>('both');
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
  const reasonOf = (i: Item): string | null => (blockReason ? blockReason(i) : null);
  // Enter picks the best-scoring pickable item (ties: display order, sections are in tier order).
  const first = bestMatch(sections.flatMap((s) => s.items).filter((i) => reasonOf(i) === null), query);
  const selected = shown.find((i) => i.id === selectedId) ?? null;
  const selectedReason = selected ? reasonOf(selected) : null;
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
          <StatFilterSidebar
            groupIds={groupIds}
            onToggle={toggleGroup}
            onClear={() => setGroupIds([])}
            scope={scope}
            onScope={setScope}
          />
          <div className="shop-grid">
            {sections.map((s) => (
              <section key={s.tier}>
                <h3 className="shop-section">{s.label}</h3>
                <div className="shop-items">
                  {s.items.map((i) => {
                    const reason = reasonOf(i);
                    return (
                      <button
                        key={i.id}
                        type="button"
                        className={`shop-item${selectedId === i.id ? ' selected' : ''}${reason ? ' blocked' : ''}`}
                        title={reason ? `${i.name} (${i.gold.total}g): ${reason}` : `${i.name} (${i.gold.total}g)`}
                        aria-pressed={selectedId === i.id}
                        aria-label={`${i.name}, ${i.gold.total} gold${scope === 'both' && matches.get(i.id)?.passiveOnly ? ', matched in passive' : ''}`}
                        onClick={() => setSelectedId(i.id)}
                        onDoubleClick={() => { if (!reason) onPick(i); }}
                      >
                        <img src={itemImageUrl(version, i.image)} alt={i.name} width={40} height={40} loading="lazy" />
                        <span className="shop-cost">{i.gold.total}</span>
                        {scope === 'both' && matches.get(i.id)?.passiveOnly && (
                          <span className="shop-badge" title="Matched in the passive text" aria-hidden="true">P</span>
                        )}
                      </button>
                    );
                  })}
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
                {selectedReason && <p className="small shop-blocked-reason">{selectedReason}</p>}
                <button type="button" disabled={selectedReason !== null} onClick={() => onPick(selected)}>Add to build</button>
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
