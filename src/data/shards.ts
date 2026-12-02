import { FALLBACK_SHARD_DATA, allShardValuesFromData, parseShardValues, type ShardData, type ShardValueKey } from '../engine/runes';
import { patchFolderOf } from './patch';

const CD = 'https://raw.communitydragon.org';
const CACHE_PREFIX = 'lolsim:shards:v1:';

export const perksUrl = (folder: string): string =>
  `${CD}/${folder}/plugins/rcp-be-lol-game-data/global/default/v1/perks.json`;

function readShardCache(version: string): ShardData | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + version);
    if (!raw) return null;
    // Re-parse is not possible (only values are stored), so validate the stored shape.
    const parsed = JSON.parse(raw) as Partial<ShardData>;
    const v = parsed.values as Record<string, unknown> | undefined;
    if (!v || !parsed.fromData || parsed.source !== 'patch') return null;
    for (const k of Object.keys(FALLBACK_SHARD_DATA.values) as ShardValueKey[]) {
      if (typeof v[k] !== 'number' || !Number.isFinite(v[k])) return null;
    }
    return parsed as ShardData;
  } catch {
    return null;
  }
}

function writeShardCache(version: string, data: ShardData): void {
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('lolsim:shards:') && k !== CACHE_PREFIX + version) stale.push(k);
    }
    stale.forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(CACHE_PREFIX + version, JSON.stringify(data));
  } catch {
    /* private mode / quota: ignore */
  }
}

/**
 * Loads the stat shard values from Community Dragon perks.json (patch folder of the version, `latest` on 404).
 * Never throws: any failure gives the constant fallback. Only a complete result of the exact patch folder is cached.
 */
export async function loadShardData(version: string): Promise<ShardData> {
  const cached = readShardCache(version);
  if (cached) return cached;
  try {
    const folder = patchFolderOf(version);
    let usedFolder = folder;
    let res = await fetch(perksUrl(folder));
    if (res.status === 404) {
      usedFolder = 'latest';
      res = await fetch(perksUrl('latest'));
    }
    if (!res.ok) return FALLBACK_SHARD_DATA;
    const parsed = parseShardValues(await res.json());
    const data: ShardData = usedFolder === 'latest' && parsed.source === 'patch' ? { ...parsed, source: 'latest' } : parsed;
    if (usedFolder === folder && allShardValuesFromData(data)) writeShardCache(version, data);
    return data;
  } catch {
    return FALLBACK_SHARD_DATA;
  }
}
