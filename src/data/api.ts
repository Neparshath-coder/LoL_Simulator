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

const POSITION_ICON_NAMES: Record<string, string> = {
  top: 'top', jungle: 'jungle', mid: 'middle', bot: 'bottom', support: 'utility',
};

/** Data Dragon has no champion class icons; Community Dragon's champion-details role icons are used. Always a string. */
export function classIconUrl(tag: string): string {
  return `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champion-details/global/default/role-icon-${tag.toLowerCase()}.png`;
}

/** Stat icon (e.g. 'scalead') from Community Dragon's texticons folder. */
export function statIconUrl(icon: string): string {
  return `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol/statsicon/${icon}.png`;
}

/** Data Dragon has no role icons; Community Dragon's Clash position icons are used. Null when a role has no icon. */
export function roleIconUrl(role: string): string | null {
  const name = POSITION_ICON_NAMES[role];
  if (!name) return null;
  return `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/images/position-selector/positions/icon-position-${name}.png`;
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
