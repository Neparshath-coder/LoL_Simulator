import { useCallback, useEffect, useState } from 'react';
import type { ChampionAbilities } from '../types';
import { buildChampionAbilities } from '../engine/abilityParser';
import { readAbilityCache, writeAbilityCache } from './abilityCache';
import { useGameData } from './useGameData';

const DD = 'https://ddragon.leagueoflegends.com';
const CD = 'https://raw.communitydragon.org';

/**
 * Data Dragon champion ids that differ from the Community Dragon folder / file name once lower-cased.
 * Checked against all 173 champions of patch 16.23 (including MonkeyKing = Wukong, FiddleSticks, Nunu, Renata,
 * Belveth, KSante): the lower-cased Data Dragon id is the Community Dragon name for every one of them.
 */
const CDRAGON_ID_OVERRIDES: Record<string, string> = {};

export function cdragonName(championId: string): string {
  return (CDRAGON_ID_OVERRIDES[championId] ?? championId).toLowerCase();
}

/** `16.23.1` -> `16.23`. */
export function patchFolderOf(version: string): string {
  const [major, minor] = version.split('.');
  return minor === undefined ? version : `${major}.${minor}`;
}

export const ddChampionDetailUrl = (version: string, championId: string): string =>
  `${DD}/cdn/${version}/data/en_US/champion/${championId}.json`;

export const cdragonChampionUrl = (folder: string, championId: string): string => {
  const n = cdragonName(championId);
  return `${CD}/${folder}/game/data/characters/${n}/${n}.bin.json`;
};

/** Spell icon URLs: Data Dragon for the normal abilities, Community Dragon for forms without a Data Dragon image. */
export function abilityIconUrl(version: string, patchFolder: string, icon: { dd?: { full: string; group: 'spell' | 'passive' }; cdragon?: string }): string | null {
  if (icon.dd) return `${DD}/cdn/${version}/img/${icon.dd.group}/${icon.dd.full}`;
  if (icon.cdragon) return `${CD}/${patchFolder}/game/${icon.cdragon}`;
  return null;
}

async function getJson(url: string): Promise<{ ok: true; json: unknown } | { ok: false; status: number }> {
  const res = await fetch(url);
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, json: await res.json() };
}

/** Loads (and caches per version + champion) the abilities of one champion. */
export async function loadChampionAbilities(version: string, championId: string): Promise<ChampionAbilities> {
  const cached = readAbilityCache(version, championId);
  if (cached) return cached;

  const ddResult = await getJson(ddChampionDetailUrl(version, championId));
  if (!ddResult.ok) throw new Error(`Data Dragon champion details failed (${ddResult.status}) for ${championId}`);
  const dd = (ddResult.json as { data?: Record<string, unknown> }).data?.[championId];
  if (!dd) throw new Error(`Data Dragon has no data for ${championId}`);

  // Community Dragon: the patch folder of the Data Dragon version, `latest` if that folder does not exist (404).
  const folder = patchFolderOf(version);
  let patchFolder = folder;
  let cdResult = await getJson(cdragonChampionUrl(folder, championId));
  if (!cdResult.ok && cdResult.status === 404) {
    patchFolder = 'latest';
    cdResult = await getJson(cdragonChampionUrl('latest', championId));
  }
  if (!cdResult.ok) throw new Error(`Community Dragon ability data failed (${cdResult.status}) for ${championId}`);

  const abilities = buildChampionAbilities({ championId, version, patchFolder, dd, cd: cdResult.json });
  // The `latest` fallback is a different patch than the Data Dragon version: never cache it (the patch folder may exist next time).
  if (patchFolder === folder) writeAbilityCache(abilities);
  return abilities;
}

// One in-flight request per champion, finished results are kept for the session.
const inflight = new Map<string, Promise<ChampionAbilities>>();
const session = new Map<string, ChampionAbilities>();

function loadOnce(version: string, championId: string): Promise<ChampionAbilities> {
  const key = `${version}:${championId}`;
  const done = session.get(key);
  if (done) return Promise.resolve(done);
  let p = inflight.get(key);
  if (!p) {
    p = loadChampionAbilities(version, championId).then(
      (a) => { session.set(key, a); inflight.delete(key); return a; },
      (e: unknown) => { inflight.delete(key); throw e; },
    );
    inflight.set(key, p);
  }
  return p;
}

export interface ChampionAbilitiesState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  data: ChampionAbilities | null;
  error: string | null;
  retry: () => void;
}

/**
 * Lazy per-champion ability loading. `championId` null = nothing selected (status 'idle').
 * Needs <GameDataProvider> for the Data Dragon version.
 */
export function useChampionAbilities(championId: string | null): ChampionAbilitiesState {
  const { version } = useGameData();
  const [attempt, setAttempt] = useState(0);
  // `forKey` tags the state with the champion / version it belongs to: after a champion change the old data is never returned.
  const [state, setState] = useState<Omit<ChampionAbilitiesState, 'retry'> & { forKey: string | null }>({ status: 'idle', data: null, error: null, forKey: null });
  const key = championId && version ? `${version}:${championId}` : null;

  useEffect(() => {
    if (!championId || !version) {
      setState({ status: 'idle', data: null, error: null, forKey: null });
      return;
    }
    let cancelled = false;
    const done = session.get(`${version}:${championId}`);
    if (done) {
      setState({ status: 'ready', data: done, error: null, forKey: key });
      return;
    }
    setState({ status: 'loading', data: null, error: null, forKey: key });
    loadOnce(version, championId).then(
      (data) => { if (!cancelled) setState({ status: 'ready', data, error: null, forKey: key }); },
      (e: unknown) => { if (!cancelled) setState({ status: 'error', data: null, error: e instanceof Error ? e.message : String(e), forKey: key }); },
    );
    return () => { cancelled = true; };
  }, [championId, version, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  if (state.forKey !== key) return { status: key ? 'loading' : 'idle', data: null, error: null, retry };
  return { status: state.status, data: state.data, error: state.error, retry };
}
