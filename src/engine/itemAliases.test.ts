import { describe, expect, it } from 'vitest';
import { EXTRA_ITEM_ALIASES, itemSearchAliases } from './itemAliases';
import { normalizeSearch } from './fuzzySearch';
import { bestMatch, filterItems, type ItemFilter } from './itemFilters';
import { makeItem } from './fixtures';

const ldr = makeItem("Lord Dominik's Regards", 3000, {});
const dcap = makeItem("Rabadon's Deathcap", 3600, {});
const zerks = makeItem("Berserker's Greaves", 1100, {});
const sword = makeItem('Long Sword', 350, {});

describe('itemSearchAliases', () => {
  it('merges and dedupes with colloq aliases', () => {
    const item = makeItem("Rabadon's Deathcap", 3600, {}, { aliases: ['dcap', 'deathcap'] });
    const { aliases, strong } = itemSearchAliases(item);
    expect(aliases).toContain('deathcap');
    expect(strong).toContain('rabadons');
    expect(strong).toContain('dcap');
    expect(aliases).not.toContain('dcap');
  });
  it('ignores unknown names', () => {
    expect(itemSearchAliases(makeItem('Nonexistent Thing', 1, {}))).toEqual({ aliases: [], strong: [] });
    expect(itemSearchAliases(makeItem('Nonexistent Thing', 1, {}, { aliases: ['x1'] }))).toEqual({ aliases: ['x1'], strong: [] });
  });
  it('has normalisation-safe keys and aliases', () => {
    const keys = Object.keys(EXTRA_ITEM_ALIASES).map(normalizeSearch);
    expect(new Set(keys).size).toBe(keys.length);
    for (const als of Object.values(EXTRA_ITEM_ALIASES)) {
      expect(als.length).toBeGreaterThan(0);
      for (const a of als) {
        expect(a).not.toBe('');
        expect(a).toBe(normalizeSearch(a));
      }
    }
  });
});

describe('search with extra aliases', () => {
  const items = [sword, ldr, dcap, zerks];
  const filter = (query: string): ItemFilter => ({ query, groupIds: [], scope: 'both' });
  it('filterItems finds items by community abbreviations', () => {
    for (const [q, name] of [['ldr', ldr.name], ['dcap', dcap.name], ['zerks', zerks.name]]) {
      expect(filterItems(items, filter(q)).map((i) => i.name)).toContain(name);
    }
  });
  it('bestMatch finds items by community abbreviations', () => {
    expect(bestMatch(items, 'ldr')?.name).toBe(ldr.name);
    expect(bestMatch(items, 'dcap')?.name).toBe(dcap.name);
    expect(bestMatch(items, 'zerks')?.name).toBe(zerks.name);
  });
  it('strong aliases beat name prefixes of other items', () => {
    const th = makeItem('Titanic Hydra', 3300, {});
    const collector = makeItem('The Collector', 3000, {});
    const thorn = makeItem('Thornmail', 2700, {});
    expect(bestMatch([collector, thorn, th], 'th')?.name).toBe('Titanic Hydra');
    const im = makeItem('Imperial Mandate', 2500, {});
    const bow = makeItem('Immortal Shieldbow', 3000, {});
    expect(bestMatch([bow, im], 'im')?.name).toBe('Imperial Mandate');
  });
  it('colloq aliases still lose to a name prefix', () => {
    const lich = makeItem('Lich Bane', 3000, {}, { aliases: ['zz'] });
    const zzz = makeItem('Zzz Item', 100, {});
    expect(bestMatch([lich, zzz], 'zz')?.name).toBe('Zzz Item');
  });
});
