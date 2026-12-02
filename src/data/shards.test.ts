import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_SHARD_DATA } from '../engine/runes';
import { loadShardData, perksUrl } from './shards';

const PERKS = [
  { id: 5008, longDesc: '+9 <font>Adaptive Force</font>' },
  { id: 5005, longDesc: '+10% Attack Speed' },
  { id: 5007, longDesc: '+8 <font>Ability Haste</font> ' },
  { id: 5010, longDesc: '+2.5% <font>Move Speed</font>' },
  { id: 5001, longDesc: '+10-180 Health (based on level)' },
  { id: 5011, longDesc: '+65 Health' },
  { id: 5013, longDesc: '+15% Tenacity and Slow Resist' },
];

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    map,
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
}

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const status = (n: number) => ({ ok: false, status: n, json: async () => ({}) });

describe('loadShardData', () => {
  let storage: ReturnType<typeof fakeStorage>;
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    storage = fakeStorage();
    fetchMock = vi.fn();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('reads the patch folder and caches the result', async () => {
    fetchMock.mockResolvedValueOnce(ok(PERKS));
    const d = await loadShardData('16.23.1');
    expect(fetchMock).toHaveBeenCalledWith(perksUrl('16.23'));
    expect(d.source).toBe('patch');
    expect(d.values.healthScalingMax).toBe(180);
    expect(storage.getItem('lolsim:shards:v1:16.23.1')).not.toBeNull();
    // second call comes from the cache
    expect((await loadShardData('16.23.1')).source).toBe('patch');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('uses latest on 404, marks the source and does not cache', async () => {
    fetchMock.mockResolvedValueOnce(status(404)).mockResolvedValueOnce(ok(PERKS));
    const d = await loadShardData('16.24.1');
    expect(fetchMock).toHaveBeenNthCalledWith(2, perksUrl('latest'));
    expect(d.source).toBe('latest');
    expect(d.values.health).toBe(65);
    expect(storage.map.size).toBe(0);
  });

  it('falls back on a network error or a bad status and does not cache', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await loadShardData('16.23.1')).toEqual(FALLBACK_SHARD_DATA);
    fetchMock.mockResolvedValueOnce(status(500));
    expect(await loadShardData('16.23.1')).toEqual(FALLBACK_SHARD_DATA);
    expect(storage.map.size).toBe(0);
  });

  it('does not cache a partly parsed result', async () => {
    fetchMock.mockResolvedValueOnce(ok([PERKS[0]]));
    const d = await loadShardData('16.23.1');
    expect(d.source).toBe('patch');
    expect(d.fromData.health).toBe(false);
    expect(storage.map.size).toBe(0);
  });

  it('refetches when the cache entry is corrupt', async () => {
    for (const bad of ['not json', '{"values":{"health":"x"},"fromData":{}}', '{}']) {
      storage.setItem('lolsim:shards:v1:16.23.1', bad);
      fetchMock.mockResolvedValueOnce(ok(PERKS));
      const d = await loadShardData('16.23.1');
      expect(d.source).toBe('patch');
      expect(JSON.parse(storage.getItem('lolsim:shards:v1:16.23.1')!).source).toBe('patch');
    }
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('removes old shard keys and leaves other keys alone', async () => {
    storage.setItem('lolsim:shards:v1:16.22.1', '{}');
    storage.setItem('lolsim:data:v11:16.22.1', 'keep');
    storage.setItem('other', 'keep');
    fetchMock.mockResolvedValueOnce(ok(PERKS));
    await loadShardData('16.23.1');
    expect(storage.getItem('lolsim:shards:v1:16.22.1')).toBeNull();
    expect(storage.getItem('lolsim:data:v11:16.22.1')).toBe('keep');
    expect(storage.getItem('other')).toBe('keep');
    expect(storage.getItem('lolsim:shards:v1:16.23.1')).not.toBeNull();
  });
});
