import { afterEach, describe, expect, it, vi } from 'vitest';
import { abilityIconUrl, cdragonChampionUrl, cdragonName, ddChampionDetailUrl, loadChampionAbilities, patchFolderOf } from './abilities';
import { annieFixture } from '../engine/abilityFixtures';
import { abilityCacheKey } from './abilityCache';

afterEach(() => { vi.unstubAllGlobals(); });

describe('urls', () => {
  it('derives the Community Dragon patch folder from the Data Dragon version', () => {
    expect(patchFolderOf('16.23.1')).toBe('16.23');
    expect(patchFolderOf('16.3.1')).toBe('16.3');
    expect(patchFolderOf('latest')).toBe('latest');
  });
  it('Data Dragon champion detail and Community Dragon bin urls (lower-case ids)', () => {
    expect(ddChampionDetailUrl('16.23.1', 'Annie')).toBe('https://ddragon.leagueoflegends.com/cdn/16.23.1/data/en_US/champion/Annie.json');
    expect(cdragonChampionUrl('16.23', 'MonkeyKing')).toBe('https://raw.communitydragon.org/16.23/game/data/characters/monkeyking/monkeyking.bin.json');
    expect(cdragonChampionUrl('latest', 'FiddleSticks')).toContain('/latest/game/data/characters/fiddlesticks/fiddlesticks.bin.json');
    expect(cdragonName('Nunu')).toBe('nunu');
  });
  it('ability icon urls: Data Dragon spell / passive images or Community Dragon icons', () => {
    expect(abilityIconUrl('16.23.1', '16.23', { dd: { full: 'AnnieQ.png', group: 'spell' } })).toBe('https://ddragon.leagueoflegends.com/cdn/16.23.1/img/spell/AnnieQ.png');
    expect(abilityIconUrl('16.23.1', '16.23', { dd: { full: 'Annie_Passive.png', group: 'passive' } })).toContain('/img/passive/Annie_Passive.png');
    expect(abilityIconUrl('16.23.1', '16.23', { cdragon: 'assets/characters/nidalee/hud/icons2d/nidalee_q2.png' }))
      .toBe('https://raw.communitydragon.org/16.23/game/assets/characters/nidalee/hud/icons2d/nidalee_q2.png');
    expect(abilityIconUrl('16.23.1', '16.23', {})).toBeNull();
  });
});

function mockFetch(responses: Record<string, { status: number; body?: unknown }>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    const r = responses[url] ?? { status: 404 };
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body } as Response;
  });
  return calls;
}

describe('loadChampionAbilities', () => {
  const ddUrl = ddChampionDetailUrl('16.23.1', 'Annie');
  const ddBody = { data: { Annie: annieFixture.dd } };

  it('loads Data Dragon + Community Dragon of the patch folder and records the folder', async () => {
    const calls = mockFetch({ [ddUrl]: { status: 200, body: ddBody }, [cdragonChampionUrl('16.23', 'Annie')]: { status: 200, body: annieFixture.cd } });
    const r = await loadChampionAbilities('16.23.1', 'Annie');
    expect(r.patchFolder).toBe('16.23');
    expect(r.abilities.map((a) => a.slot)).toEqual(['P', 'Q', 'W', 'E', 'R']);
    expect(calls).toEqual([ddUrl, cdragonChampionUrl('16.23', 'Annie')]);
  });
  it('falls back to the latest folder when the patch folder returns 404 and says so', async () => {
    const calls = mockFetch({ [ddUrl]: { status: 200, body: ddBody }, [cdragonChampionUrl('latest', 'Annie')]: { status: 200, body: annieFixture.cd } });
    const r = await loadChampionAbilities('16.23.1', 'Annie');
    expect(r.patchFolder).toBe('latest');
    expect(calls).toContain(cdragonChampionUrl('latest', 'Annie'));
  });
  it('caches the patch-folder result but not the `latest` fallback (the folder may exist next time)', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      get length() { return store.size; },
      key: (i: number) => [...store.keys()][i] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
    mockFetch({ [ddUrl]: { status: 200, body: ddBody }, [cdragonChampionUrl('latest', 'Annie')]: { status: 200, body: annieFixture.cd } });
    await loadChampionAbilities('16.23.1', 'Annie');
    expect(store.has(abilityCacheKey('16.23.1', 'Annie'))).toBe(false);
    mockFetch({ [ddUrl]: { status: 200, body: ddBody }, [cdragonChampionUrl('16.23', 'Annie')]: { status: 200, body: annieFixture.cd } });
    await loadChampionAbilities('16.23.1', 'Annie');
    expect(store.has(abilityCacheKey('16.23.1', 'Annie'))).toBe(true);
  });
  it('does not fall back on other errors and reports a readable error', async () => {
    mockFetch({ [ddUrl]: { status: 200, body: ddBody }, [cdragonChampionUrl('16.23', 'Annie')]: { status: 500 } });
    await expect(loadChampionAbilities('16.23.1', 'Annie')).rejects.toThrow(/Community Dragon.*500/);
    mockFetch({ [ddUrl]: { status: 404 } });
    await expect(loadChampionAbilities('16.23.1', 'Annie')).rejects.toThrow(/Data Dragon/);
    mockFetch({ [ddUrl]: { status: 200, body: { data: {} } } });
    await expect(loadChampionAbilities('16.23.1', 'Annie')).rejects.toThrow(/no data/);
  });
});
