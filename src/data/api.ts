import { isUsableSnapshot, readCache, writeCache, type GameDataSnapshot } from './cache';
import { normalizeChampions, normalizeItems, normalizeRoleQuests, normalizeRuneTrees, type RawChampion, type RawItem } from './normalize';

const BASE = 'https://ddragon.leagueoflegends.com';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status}) for ${url}`);
  return (await res.json()) as T;
}

export function championImageUrl(version: string, image: string): string {
  return `${BASE}/cdn/${version}/img/champion/${image}`;
}

/** Rune and tree icons have no version in the path. */
export function runeIconUrl(icon: string): string {
  return `${BASE}/cdn/img/${icon}`;
}

export function itemImageUrl(version: string, image: string): string {
  return `${BASE}/cdn/${version}/img/item/${image}`;
}

/** Loads (and caches per version) the normalised champion, item and rune data. */
export async function loadGameData(): Promise<GameDataSnapshot> {
  const versions = await getJson<string[]>(`${BASE}/api/versions.json`);
  const version = versions[0];
  if (!version) throw new Error('Data Dragon returned no versions');

  const cached = readCache(version);
  if (cached) return cached;

  const [champs, items, runes] = await Promise.all([
    getJson<{ data: Record<string, RawChampion> }>(`${BASE}/cdn/${version}/data/en_US/champion.json`),
    getJson<{ data: Record<string, RawItem> }>(`${BASE}/cdn/${version}/data/en_US/item.json`),
    // Runes are optional: a failure here must not fail the whole load.
    getJson<unknown>(`${BASE}/cdn/${version}/data/en_US/runesReforged.json`).catch((): unknown => []),
  ]);
  const snapshot: GameDataSnapshot = {
    version,
    champions: normalizeChampions(champs.data),
    items: normalizeItems(items.data),
    runeTrees: normalizeRuneTrees(runes),
    roleQuests: normalizeRoleQuests(items.data),
  };
  // Do not cache a snapshot without rune trees, so the next load retries them.
  if (isUsableSnapshot(snapshot, version)) writeCache(snapshot);
  return snapshot;
}
