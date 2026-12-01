import type { Champion, Item } from '../types';

export interface GameDataSnapshot {
  version: string;
  champions: Champion[];
  items: Item[];
}

/** Bump when the normalised shape changes so stale caches are ignored. */
const PREFIX = 'lolsim:data:v2:';

export function readCache(version: string): GameDataSnapshot | null {
  try {
    const raw = localStorage.getItem(PREFIX + version);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameDataSnapshot;
    if (parsed.version !== version || !Array.isArray(parsed.champions) || !Array.isArray(parsed.items)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Stores the snapshot and removes caches of older versions. Errors are ignored. */
export function writeCache(snapshot: GameDataSnapshot): void {
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('lolsim:data:') && k !== PREFIX + snapshot.version) stale.push(k);
    }
    stale.forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(PREFIX + snapshot.version, JSON.stringify(snapshot));
  } catch {
    /* private mode / quota: ignore */
  }
}
