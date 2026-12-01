import { readCache, writeCache, type GameDataSnapshot } from './cache';
import { normalizeChampions, normalizeItems, type RawChampion, type RawItem } from './normalize';

const BASE = 'https://ddragon.leagueoflegends.com';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status}) for ${url}`);
  return (await res.json()) as T;
}

export function championImageUrl(version: string, image: string): string {
  return `${BASE}/cdn/${version}/img/champion/${image}`;
}

export function itemImageUrl(version: string, image: string): string {
  return `${BASE}/cdn/${version}/img/item/${image}`;
}

/** Loads (and caches per version) the normalised champion + item data. */
export async function loadGameData(): Promise<GameDataSnapshot> {
  const versions = await getJson<string[]>(`${BASE}/api/versions.json`);
  const version = versions[0];
  if (!version) throw new Error('Data Dragon returned no versions');

  const cached = readCache(version);
  if (cached) return cached;

  const [champs, items] = await Promise.all([
    getJson<{ data: Record<string, RawChampion> }>(`${BASE}/cdn/${version}/data/en_US/champion.json`),
    getJson<{ data: Record<string, RawItem> }>(`${BASE}/cdn/${version}/data/en_US/item.json`),
  ]);
  const snapshot: GameDataSnapshot = {
    version,
    champions: normalizeChampions(champs.data),
    items: normalizeItems(items.data),
  };
  writeCache(snapshot);
  return snapshot;
}
