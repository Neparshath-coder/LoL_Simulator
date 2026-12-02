import { useEffect, useMemo, useState } from 'react';
import { championImageUrl, classIconUrl } from '../data/api';
import type { Champion } from '../types';

interface Props {
  champions: Champion[];
  version: string;
  onPick: (champion: Champion) => void;
  onClose: () => void;
}

export function ChampionPicker({ champions, version, onPick, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [failedIcons, setFailedIcons] = useState<Set<string>>(new Set());

  const roles = useMemo(() => [...new Set(champions.flatMap((c) => c.tags))].sort(), [champions]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return champions.filter((c) => (!q || c.name.toLowerCase().includes(q)) && (!role || c.tags.includes(role)));
  }, [champions, query, role]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide" role="dialog" aria-label="Pick a champion" onClick={(e) => e.stopPropagation()}>
        <div className="toolbar">
          <input
            autoFocus
            placeholder="Search champions"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (shown.length === 0) return;
              if (e.key === 'Enter') onPick(shown[0]);
              else if (e.key === 'Tab' && !e.shiftKey && query.trim() !== '') {
                e.preventDefault();
                onPick(shown[0]);
              }
            }}
          />
          <div className="role-buttons" role="radiogroup" aria-label="Role filter">
            <button
              type="button"
              role="radio"
              aria-checked={role === ''}
              className={`role-btn text${role === '' ? ' selected' : ''}`}
              onClick={() => setRole('')}
            >
              All
            </button>
            {roles.map((r) => {
              const failed = failedIcons.has(r);
              return (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={role === r}
                  aria-label={r}
                  title={r}
                  className={`role-btn${failed ? ' text' : ''}${role === r ? ' selected' : ''}`}
                  onClick={() => setRole(role === r ? '' : r)}
                >
                  {failed ? (
                    r
                  ) : (
                    <img
                      src={classIconUrl(r)}
                      alt=""
                      width={28}
                      height={28}
                      onError={() => setFailedIcons((prev) => new Set(prev).add(r))}
                    />
                  )}
                </button>
              );
            })}
          </div>
          <span className="muted">{shown.length} champions</span>
          <button type="button" onClick={onClose}>Close</button>
        </div>
        <div className="champ-grid">
          {shown.map((c) => (
            <button key={c.id} type="button" className="champ-card" onClick={() => onPick(c)} title={c.name}>
              <img src={championImageUrl(version, c.image)} alt="" width={56} height={56} loading="lazy" />
              <span>{c.name}</span>
              <span className="muted small">{c.tags.join(', ')}</span>
            </button>
          ))}
          {shown.length === 0 && <p className="muted">No champions match.</p>}
        </div>
      </div>
    </div>
  );
}
