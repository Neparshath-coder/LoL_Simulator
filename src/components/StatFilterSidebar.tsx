import { useState } from 'react';
import { statIconUrl } from '../data/api';
import { STAT_GROUPS } from '../engine/itemFilters';
import type { FilterScope } from '../engine/itemFilters';
import { statClass } from './statMeta';

interface Props {
  groupIds: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
  scope: FilterScope;
  onScope: (scope: FilterScope) => void;
  className?: string;
}

const SCOPES: { id: FilterScope; label: string }[] = [
  { id: 'both', label: 'Stats + passives' },
  { id: 'stats', label: 'Stats only' },
  { id: 'passives', label: 'Passives only' },
];

export function StatFilterSidebar({ groupIds, onToggle, onClear, scope, onScope, className }: Props) {
  const [failedIcons, setFailedIcons] = useState<Set<string>>(new Set());

  return (
    <aside className={`shop-side${className ? ` ${className}` : ''}`} aria-label="Stat filters">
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
              onClick={() => onToggle(g.id)}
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
            onClick={() => onScope(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <button type="button" onClick={onClear} disabled={groupIds.length === 0}>Clear</button>
    </aside>
  );
}
