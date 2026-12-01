import type { Champion, Item, RoleQuestData, RuneTree } from '../types';

export interface GameDataSnapshot {
  version: string;
  champions: Champion[];
  items: Item[];
  runeTrees: RuneTree[];
  roleQuests: RoleQuestData;
}

/** Bump when the normalised shape changes so stale caches are ignored. */
const PREFIX = 'lolsim:data:v5:';

/** A snapshot is cacheable/usable only with champions, items and (non-empty) rune trees. */
export function isUsableSnapshot(s: Partial<GameDataSnapshot> | null | undefined, version: string): s is GameDataSnapshot {
  return (
    !!s &&
    s.version === version &&
    Array.isArray(s.champions) &&
    Array.isArray(s.items) &&
    Array.isArray(s.runeTrees) &&
    s.runeTrees.length > 0 &&
    typeof s.roleQuests === 'object' &&
    s.roleQuests !== null
  );
}

export function readCache(version: string): GameDataSnapshot | null {
  try {
    const raw = localStorage.getItem(PREFIX + version);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GameDataSnapshot>;
    return isUsableSnapshot(parsed, version) ? parsed : null;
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
