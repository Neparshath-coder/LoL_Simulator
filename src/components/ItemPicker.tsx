import { useMemo, useState } from 'react';
import { itemImageUrl } from '../data/api';
import type { Item } from '../types';

interface Props {
  items: Item[];
  version: string;
  onPick: (item: Item) => void;
  onClose: () => void;
}

export function ItemPicker({ items, version, onPick, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');

  const tags = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort(), [items]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (i) => (!q || i.name.toLowerCase().includes(q)) && (!tag || i.tags.includes(tag)),
    );
  }, [items, query, tag]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="Pick an item" onClick={(e) => e.stopPropagation()}>
        <div className="toolbar">
          <input autoFocus placeholder="Search items" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag filter">
            <option value="">All tags</option>
            {tags.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <button onClick={onClose}>Close</button>
        </div>
        <div className="picker-list">
          {shown.map((i) => (
            <button key={i.id} className="picker-item" onClick={() => onPick(i)} title={i.name}>
              <img src={itemImageUrl(version, i.image)} alt="" width={32} height={32} loading="lazy" />
              <span>{i.name}</span>
              <span className="muted">{i.gold.total}g</span>
            </button>
          ))}
          {shown.length === 0 && <p className="muted">No items match.</p>}
        </div>
      </div>
    </div>
  );
}
