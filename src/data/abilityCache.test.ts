import { describe, expect, it } from 'vitest';
import type { ChampionAbilities } from '../types';
import { PARSER_VERSION } from '../engine/abilityParser';
import { ABILITY_CACHE_PREFIX, abilityCacheKey, readAbilityCache, writeAbilityCache, type StorageLike } from './abilityCache';

const entry = (version: string, championId: string): ChampionAbilities => ({
  version, patchFolder: '16.23', championId, resource: 'mana', resourceName: 'Mana', abilities: [],
});

/** In-memory storage; `limit` is the max number of entries (a write above it throws like a full quota). */
function fakeStorage(limit = Infinity): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (!map.has(k) && map.size >= limit) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('ability cache', () => {
  it('stores and reads per version and champion', () => {
    const s = fakeStorage();
    writeAbilityCache(entry('16.23.1', 'Annie'), s);
    expect(readAbilityCache('16.23.1', 'Annie', s)?.championId).toBe('Annie');
    expect(readAbilityCache('16.23.1', 'Rumble', s)).toBeNull();
    expect(readAbilityCache('16.24.1', 'Annie', s)).toBeNull();
    expect(s.map.has(abilityCacheKey('16.23.1', 'Annie'))).toBe(true);
  });
  it('removes entries of other patches when writing', () => {
    const s = fakeStorage();
    writeAbilityCache(entry('16.22.1', 'Annie'), s);
    writeAbilityCache(entry('16.23.1', 'Rumble'), s);
    expect([...s.map.keys()]).toEqual([abilityCacheKey('16.23.1', 'Rumble')]);
  });
  it('keeps other champions of the same patch and other data entries', () => {
    const s = fakeStorage();
    s.setItem('lolsim:data:v7:16.23.1', '{}');
    writeAbilityCache(entry('16.23.1', 'Annie'), s);
    writeAbilityCache(entry('16.23.1', 'Rumble'), s);
    expect(s.map.size).toBe(3);
  });
  it('on a quota error evicts the other ability entries and retries; if that fails it stays silent', () => {
    const s = fakeStorage(2);
    s.setItem('lolsim:data:v7:16.23.1', '{}');
    writeAbilityCache(entry('16.23.1', 'Annie'), s); // 2 entries now
    writeAbilityCache(entry('16.23.1', 'Rumble'), s); // quota: Annie is evicted
    expect(readAbilityCache('16.23.1', 'Rumble', s)).not.toBeNull();
    expect(readAbilityCache('16.23.1', 'Annie', s)).toBeNull();
    const full = fakeStorage(0);
    expect(() => writeAbilityCache(entry('16.23.1', 'Annie'), full)).not.toThrow();
  });
  it('ignores corrupt or mismatching entries and missing storage', () => {
    const s = fakeStorage();
    s.setItem(abilityCacheKey('16.23.1', 'Annie'), '{not json');
    expect(readAbilityCache('16.23.1', 'Annie', s)).toBeNull();
    s.setItem(abilityCacheKey('16.23.1', 'Annie'), JSON.stringify({ ...entry('16.23.1', 'Annie'), abilities: undefined }));
    expect(readAbilityCache('16.23.1', 'Annie', s)).toBeNull();
    s.setItem(abilityCacheKey('16.23.1', 'Annie'), JSON.stringify(entry('16.23.1', 'Rumble')));
    expect(readAbilityCache('16.23.1', 'Annie', s)).toBeNull();
    expect(readAbilityCache('16.23.1', 'Annie', null)).toBeNull();
    expect(() => writeAbilityCache(entry('16.23.1', 'Annie'), null)).not.toThrow();
    const throwing: StorageLike = { length: 0, key: () => null, getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
    expect(readAbilityCache('16.23.1', 'Annie', throwing)).toBeNull();
    expect(() => writeAbilityCache(entry('16.23.1', 'Annie'), throwing)).not.toThrow();
  });
  it('the key contains the parser version; entries of an older parser are evicted on the next write', () => {
    expect(ABILITY_CACHE_PREFIX).toBe(`lolsim:abilities:p${PARSER_VERSION}:`);
    const s = fakeStorage();
    s.setItem(`lolsim:abilities:p${PARSER_VERSION - 1}:16.23.1:Annie`, JSON.stringify(entry('16.23.1', 'Annie')));
    s.setItem('lolsim:abilities:v1:16.23.1:Rumble', '{}');
    expect(readAbilityCache('16.23.1', 'Annie', s)).toBeNull(); // old parser: unreachable
    writeAbilityCache(entry('16.23.1', 'Annie'), s);
    expect([...s.map.keys()]).toEqual([abilityCacheKey('16.23.1', 'Annie')]);
  });
});
