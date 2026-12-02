import { describe, expect, it } from 'vitest';
import { makeItem } from './fixtures';
import {
  STAT_GROUPS, bestMatch, filterItems, groupByTier, isConsumable, isElixir, itemTier, matchStatGroup,
  matchSelection, passiveText, sortItems, stripRatios,
} from './itemFilters';
import type { StatGroup } from './itemFilters';
import type { Item } from '../types';

function g(id: string): StatGroup {
  const found = STAT_GROUPS.find((x) => x.id === id);
  if (!found) throw new Error(id);
  return found;
}

function withDesc(name: string, passive: string, extra: Partial<Item> = {}, stats = {}): Item {
  return makeItem(name, 1000, stats, { description: `<stats>stuff</stats><br><passive>Unique</passive> ${passive}`, from: ['x'], ...extra });
}

const base = (stats: object, extra: Partial<Item> = {}) => makeItem('T', 3000, stats, { from: ['a'], ...extra });

describe('isConsumable / isElixir', () => {
  it('detects consumables and elixirs', () => {
    const potion = makeItem('Health Potion', 50, {}, { tags: ['Consumable'] });
    const elixir = makeItem('Elixir of Iron', 500, {}, { tags: ['Consumable'] });
    const sword = makeItem('Long Sword', 350, {}, { tags: ['Damage'] });
    expect(isConsumable(potion)).toBe(true);
    expect(isConsumable(sword)).toBe(false);
    expect(isElixir(elixir)).toBe(true);
    expect(isElixir(potion)).toBe(false);
    expect(isElixir(makeItem('Elixir of X', 1, {}, { tags: [] }))).toBe(false);
  });
});

describe('STAT_GROUPS', () => {
  it('has 16 groups with unique ids', () => {
    expect(STAT_GROUPS).toHaveLength(16);
    expect(new Set(STAT_GROUPS.map((x) => x.id)).size).toBe(16);
  });
});

describe('passiveText / stripRatios', () => {
  it('removes the stats block and tags', () => {
    const i = makeItem('a', 1, {}, { description: '<stats>+50 <attention>Attack Damage</attention></stats><br>Passive: heals.' });
    expect(passiveText(i)).toBe('Passive: heals.');
  });
  it('removes parentheses incl. nested', () => {
    expect(stripRatios('Deals damage (+ 50% bonus AD (max 100)) to enemies.')).toBe('Deals damage to enemies.');
  });
  it('removes equal to / plus ratio phrases', () => {
    expect(stripRatios('Deals damage equal to 10% bonus Attack Damage to foes.')).toBe('Deals damage to foes.');
    expect(stripRatios('Deals 20 plus 5% of your maximum Health.')).toBe('Deals 20.');
  });
});

describe('matchStatGroup', () => {
  it('matches via StatBlock key', () => {
    expect(matchStatGroup(base({ attackDamage: 40 }), g('ad'))).toEqual({ stats: true, passive: false });
    expect(matchStatGroup(base({ critDamage: 0.3 }), g('crit')).stats).toBe(true);
    expect(matchStatGroup(base({ armor: 20 }), g('ad')).stats).toBe(false);
  });
  it('matches via tag', () => {
    expect(matchStatGroup(base({}, { tags: ['OnHit'] }), g('onhit')).stats).toBe(true);
    expect(matchStatGroup(base({}, { tags: ['Boots'] }), g('ms')).stats).toBe(true);
  });
  it('matches via passive keyword and gives a snippet', () => {
    const i = withDesc('P', 'Gain 15 Attack Damage. Other sentence.');
    const m = matchStatGroup(i, g('ad'));
    expect(m.passive).toBe(true);
    expect(m.stats).toBe(false);
    expect(m.snippet).toContain('Gain 15 Attack Damage.');
  });
  it('is case-insensitive and whole word', () => {
    expect(matchStatGroup(withDesc('a', 'gain on-hit effects'), g('onhit')).passive).toBe(true);
    expect(matchStatGroup(withDesc('b', 'Grants CRIT chance'), g('crit')).passive).toBe(true);
    expect(matchStatGroup(withDesc('c', 'Mana is restored'), g('mana')).passive).toBe(true);
    expect(matchStatGroup(withDesc('f', 'Gains 20 AP'), g('ap')).passive).toBe(true);
  });
  it('ignores ratios', () => {
    expect(matchStatGroup(withDesc('a', 'Deals damage equal to 10% bonus Attack Damage.'), g('ad')).passive).toBe(false);
    expect(matchStatGroup(withDesc('b', 'Deals damage (+ 50% bonus AD).'), g('ad')).passive).toBe(false);
    expect(matchStatGroup(withDesc('c', 'Gain 15 Attack Damage.'), g('ad')).passive).toBe(true);
  });
  it('armor penetration is not Armor, magic penetration is not Magic resist', () => {
    expect(matchStatGroup(withDesc('a', 'Gain 10 armor penetration.'), g('armor')).passive).toBe(false);
    expect(matchStatGroup(withDesc('a', 'Gain 10 armor penetration.'), g('armorpen')).passive).toBe(true);
    expect(matchStatGroup(withDesc('b', 'Gain 10 magic penetration.'), g('mr')).passive).toBe(false);
    expect(matchStatGroup(withDesc('b', 'Gain 10 magic penetration.'), g('magicpen')).passive).toBe(true);
    expect(matchStatGroup(withDesc('c', 'Gain armor and armor penetration.'), g('armor')).passive).toBe(true);
  });
  it('health regen and mana regen count as their groups', () => {
    expect(matchStatGroup(withDesc('a', 'Restores health regen.'), g('health')).passive).toBe(true);
    expect(matchStatGroup(withDesc('b', 'Increases mana regen.'), g('mana')).passive).toBe(true);
  });
});

describe('itemTier and sorting', () => {
  it('classifies tiers', () => {
    expect(itemTier(makeItem('a', 1, {}, { tags: ['Consumable'] }))).toBe('other');
    expect(itemTier(makeItem('a', 1, {}, { tags: ['Trinket'] }))).toBe('other');
    expect(itemTier(makeItem('a', 1, {}, { tags: ['Boots'], from: ['x'] }))).toBe('boots');
    expect(itemTier(makeItem('a', 1, {}, { tags: ['Lane'] }))).toBe('starter');
    expect(itemTier(makeItem('a', 1, {}, { transformsFrom: '3004' }))).toBe('legendary');
    expect(itemTier(makeItem('a', 1, {}, { tags: ['Jungle'] }))).toBe('starter');
    expect(itemTier(makeItem('a', 1, {}, { into: ['y'] }))).toBe('basic');
    expect(itemTier(makeItem('a', 1, {}, { tags: ['Lane'], into: ['y'] }))).toBe('basic');
    expect(itemTier(makeItem('a', 1, {}, { from: ['x'], into: ['y'] }))).toBe('epic');
    expect(itemTier(makeItem('a', 1, {}, { from: ['x'] }))).toBe('legendary');
  });
  it('consumable beats boots/starter', () => {
    expect(itemTier(makeItem('a', 1, {}, { tags: ['Consumable', 'Lane'] }))).toBe('other');
  });
  it('sorts by cost then name and groups in section order', () => {
    const items = [
      makeItem('B', 500, {}, { from: ['x'] }),
      makeItem('A', 500, {}, { from: ['x'] }),
      makeItem('C', 100, {}, { from: ['x'] }),
      makeItem('Boot', 300, {}, { tags: ['Boots'] }),
      makeItem('Pot', 50, {}, { tags: ['Consumable'] }),
      makeItem('Doran', 450, {}, { tags: ['Lane'] }),
    ];
    expect(sortItems(items).map((i) => i.name)).toEqual(['Pot', 'C', 'Boot', 'Doran', 'A', 'B']);
    const sections = groupByTier(items);
    expect(sections.map((s) => s.tier)).toEqual(['starter', 'boots', 'legendary', 'other']);
    expect(sections[2].items.map((i) => i.name)).toEqual(['C', 'A', 'B']);
    expect(sections[0].label).toBe('Starter');
  });
});

describe('filterItems', () => {
  const sword = makeItem('Long Sword', 350, { attackDamage: 10 });
  const cloth = makeItem('Cloth Armor', 300, { armor: 15 });
  const passiveAD = makeItem('Passive Blade', 1000, { hp: 100 }, { from: ['x'], description: '<stats>+100 Health</stats><br>Gain 15 Attack Damage.' });
  const armorPen = makeItem('Pen Item', 1000, { armorPenPercent: 0.3 }, { from: ['x'], description: '<stats></stats><br>Gain armor penetration.' });
  const items = [sword, cloth, passiveAD, armorPen];
  const f = (o: Partial<Parameters<typeof filterItems>[1]>) =>
    filterItems(items, { query: '', groupIds: [], scope: 'both', ...o }).map((i) => i.name);

  it('returns all with no filter', () => expect(f({})).toHaveLength(4));
  it('filters by name case-insensitively', () => {
    expect(f({ query: ' long ' })).toEqual(['Long Sword']);
    expect(f({ query: 'zzz' })).toEqual([]);
  });
  it('is fuzzy: typos, initials and aliases', () => {
    expect(f({ query: 'long swrod' })).toEqual(['Long Sword']);
    expect(f({ query: 'ls' })).toEqual(['Long Sword']);
  });
  it('matches aliases', () => {
    const ie = makeItem('Infinity Edge', 3400, { attackDamage: 80 }, { aliases: ['ie', 'infinity'] });
    expect(filterItems([sword, ie], { query: 'ie', groupIds: [], scope: 'both' }).map((i) => i.name)).toEqual(['Infinity Edge']);
  });
  it('bestMatch picks the highest score, ties by order', () => {
    const botrk = makeItem('Blade of The Ruined King', 3200, {}, { aliases: ['bork', 'botrk'] });
    const bork = makeItem('Sbork Thing', 1000, {});
    expect(bestMatch([bork, botrk], 'bork')?.name).toBe('Blade of The Ruined King');
    expect(bestMatch([sword, cloth], '')?.name).toBe('Long Sword');
    expect(bestMatch([sword, cloth], 'zzz')).toBeUndefined();
  });
  it('scope both / stats / passives', () => {
    expect(f({ groupIds: ['ad'] })).toEqual(['Long Sword', 'Passive Blade']);
    expect(f({ groupIds: ['ad'], scope: 'stats' })).toEqual(['Long Sword']);
    expect(f({ groupIds: ['ad'], scope: 'passives' })).toEqual(['Passive Blade']);
  });
  it('armor does not match armor penetration', () => {
    expect(f({ groupIds: ['armor'] })).toEqual(['Cloth Armor']);
    expect(f({ groupIds: ['armorpen'] })).toEqual(['Pen Item']);
  });
  it('combines groups with AND', () => {
    expect(f({ groupIds: ['ad', 'health'] })).toEqual(['Passive Blade']);
    expect(f({ groupIds: ['ad', 'armor'] })).toEqual([]);
  });
});

describe('review fixes', () => {
  const T = (name: string, stats: object, extra: Partial<Item> = {}) => makeItem(name, 3000, stats, { from: ['a'], ...extra });
  describe('matchSelection', () => {
    const passiveItem = withDesc('P', 'Gain 15 Attack Damage.');
    const statItem = T('S', { attackDamage: 10 });
    it('passiveOnly only when matched via passive and not via stats', () => {
      expect(matchSelection(passiveItem, [g('ad')], 'both')).toMatchObject({ ok: true, passiveOnly: true });
      expect(matchSelection(statItem, [g('ad')], 'both')).toMatchObject({ ok: true, passiveOnly: false });
      const both = withDesc('B', 'Gain 15 Attack Damage.', {}, { attackDamage: 10 });
      expect(matchSelection(both, [g('ad')], 'both').passiveOnly).toBe(false);
    });
    it('scope passives rejects stat-only items', () => {
      expect(matchSelection(statItem, [g('ad')], 'passives').ok).toBe(false);
      expect(matchSelection(passiveItem, [g('ad')], 'stats').ok).toBe(false);
    });
    it('scope stats with a tag-only match', () => {
      expect(matchSelection(T('t', {}, { tags: ['OnHit'] }), [g('onhit')], 'stats').ok).toBe(true);
    });
    it('dedupes snippets and handles an empty group list', () => {
      const i = withDesc('D', 'Gain 15 Attack Damage and 10 Armor.');
      const m = matchSelection(i, [g('ad'), g('armor')], 'both');
      expect(m.snippets).toEqual(['Unique Gain 15 Attack Damage and 10 Armor.']);
      expect(matchSelection(i, [], 'both')).toEqual({ ok: true, passiveOnly: false, snippets: [] });
    });
  });

  it('snippet is the original sentence, not the ratio-stripped one', () => {
    const i = withDesc('R', 'Gain 15 Attack Damage (+ 10% bonus AD). Next.');
    expect(matchStatGroup(i, g('ad')).snippet).toBe('Unique Gain 15 Attack Damage (+ 10% bonus AD).');
  });

  it('enemy-owned stats do not count', () => {
    expect(matchStatGroup(withDesc('K', "Deals bonus damage based on the target's missing Health."), g('health')).passive).toBe(false);
    expect(matchStatGroup(withDesc('K', "Reduces their Armor."), g('armor')).passive).toBe(false);
    expect(matchStatGroup(withDesc('K', "Heals for 5% of Enemies' max health."), g('health')).passive).toBe(false);
    expect(matchStatGroup(withDesc('K', "Restores Health and slows the target's Armor."), g('health')).passive).toBe(true);
  });

  it('keywords inside longer words do not match (guards the word-boundary escapes)', () => {
    expect(matchStatGroup(withDesc('a', 'You feel unhealthy.'), g('health')).passive).toBe(false);
    expect(matchStatGroup(withDesc('b', 'Visit the Armory.'), g('armor')).passive).toBe(false);
    expect(matchStatGroup(withDesc('c', 'An armored foe.'), g('armor')).passive).toBe(false);
    expect(matchStatGroup(withDesc('d', 'Hits critically.'), g('crit')).passive).toBe(false);
    expect(matchStatGroup(withDesc('e', 'Manaless casting.'), g('mana')).passive).toBe(false);
    expect(matchStatGroup(withDesc('f', 'Gain Health.'), g('health')).passive).toBe(true);
  });
  it('an exclude phrase inside a longer word is not excluded, so "armor penetrations" still counts as Armor', () => {
    expect(matchStatGroup(withDesc('a', 'Gain armor penetrations.'), g('armor')).passive).toBe(true);
    expect(matchStatGroup(withDesc('b', 'Gain armor penetration.'), g('armor')).passive).toBe(false);
  });
  it('a keyword right after a digit or underscore does not match', () => {
    expect(matchStatGroup(withDesc('a', 'Gain x2AD now.'), g('ad')).passive).toBe(false);
    expect(matchStatGroup(withDesc('b', 'Gain foo_AD now.'), g('ad')).passive).toBe(false);
    expect(matchStatGroup(withDesc('c', 'Gain 2 AD now.'), g('ad')).passive).toBe(true);
  });
  it('enemy prefix also covers stat lists joined by and / commas', () => {
    expect(matchStatGroup(withDesc('a', "Reduces the target's Armor and Magic Resist."), g('mr')).passive).toBe(false);
    expect(matchStatGroup(withDesc('b', "Reduces their Armor, Magic Resist and Health."), g('health')).passive).toBe(false);
    expect(matchStatGroup(withDesc('c', "Reduces the target's Armor and grants you Magic Resist."), g('mr')).passive).toBe(true);
  });

  it('1-2 letter keywords are case-sensitive', () => {
    expect(matchStatGroup(withDesc('a', 'Gain 20 ad.'), g('ad')).passive).toBe(false);
    expect(matchStatGroup(withDesc('a', 'Gain 20 AD.'), g('ad')).passive).toBe(true);
  });

  it('hyphen counts as a word character, so "non-AD" does not match AD', () => {
    expect(matchStatGroup(withDesc('a', 'A non-AD effect.'), g('ad')).passive).toBe(false);
  });
});
