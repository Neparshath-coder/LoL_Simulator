import type { ChampionAbilities } from '../types';
import { PARSER_VERSION } from '../engine/abilityParser';

/**
 * The key contains the parser version (`PARSER_VERSION` in abilityParser.ts): parser fixes and shape changes make old entries
 * unreachable, and they are evicted on the next write.
 */
export const ABILITY_CACHE_PREFIX = `lolsim:abilities:p${PARSER_VERSION}:`;

/** The part of `Storage` we use (injectable for tests). */
export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export const abilityCacheKey = (version: string, championId: string): string => `${ABILITY_CACHE_PREFIX}${version}:${championId}`;

function isUsable(a: Partial<ChampionAbilities> | null | undefined, version: string, championId: string): a is ChampionAbilities {
  return !!a && a.version === version && a.championId === championId && Array.isArray(a.abilities) && typeof a.patchFolder === 'string';
}

/** Cached abilities of a champion for a version, or null. Never throws. */
export function readAbilityCache(version: string, championId: string, storage: StorageLike | null = defaultStorage()): ChampionAbilities | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(abilityCacheKey(version, championId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ChampionAbilities>;
    return isUsable(parsed, version, championId) ? parsed : null;
  } catch {
    return null;
  }
}

function abilityKeys(storage: StorageLike): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith('lolsim:abilities:')) keys.push(k);
  }
  return keys;
}

/**
 * Stores the abilities. Entries of other versions / cache formats are evicted first; on a quota error all other ability
 * entries are evicted and the write is retried once. Errors are never thrown.
 */
export function writeAbilityCache(abilities: ChampionAbilities, storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  const key = abilityCacheKey(abilities.version, abilities.championId);
  const value = JSON.stringify(abilities);
  try {
    for (const k of abilityKeys(storage)) {
      // Other patch or an older cache format: always stale.
      if (!k.startsWith(`${ABILITY_CACHE_PREFIX}${abilities.version}:`)) storage.removeItem(k);
    }
    storage.setItem(key, value);
    return;
  } catch {
    /* quota or private mode: evict older ability entries and retry once */
  }
  try {
    for (const k of abilityKeys(storage)) if (k !== key) storage.removeItem(k);
    storage.setItem(key, value);
  } catch {
    /* give up silently: the cache is only an optimisation */
  }
}
