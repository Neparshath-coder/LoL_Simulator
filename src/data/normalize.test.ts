import { describe, expect, it } from 'vitest';
import { normalizeChampion, normalizeItems, normalizeRuneTrees, type RawItem } from './normalize';

const rawItem = (over: Partial<RawItem> = {}): RawItem => ({
  name: 'Thing',
  description: '<mainText><stats><attention>20</attention> Ability Haste</stats></mainText>',
  gold: { base: 100, total: 1000, sell: 700, purchasable: true },
  stats: { FlatPhysicalDamageMod: 40 },
  image: { full: 'x.png' },
  maps: { '11': true },
  ...over,
});

describe('normalizeChampion', () => {
  it('maps Data Dragon fields and converts AS growth to a fraction', () => {
    const c = normalizeChampion({
      id: 'Foo', key: '1', name: 'Foo', title: 't', tags: ['Mage'], image: { full: 'Foo.png' },
      stats: {
        hp: 600, hpperlevel: 100, mp: 300, mpperlevel: 30, movespeed: 330, armor: 30, armorperlevel: 4,
        spellblock: 32, spellblockperlevel: 1.3, attackrange: 550, hpregen: 5, hpregenperlevel: 0.5,
        mpregen: 8, mpregenperlevel: 0.8, crit: 0, critperlevel: 0, attackdamage: 55,
        attackdamageperlevel: 3, attackspeedperlevel: 2.5, attackspeed: 0.625,
      },
    });
    expect(c.image).toBe('Foo.png');
    expect(c.stats.base.magicResist).toBe(32);
    expect(c.stats.base.attackSpeed).toBe(0.625);
    expect(c.stats.perLevel.attackSpeed).toBeCloseTo(0.025);
  });
});

describe('normalizeItems: aliases', () => {
  it('splits, normalises and dedupes colloq', () => {
    const [item] = normalizeItems({ '1': rawItem({ colloq: ";brk;Bork;bork; B. F ;;botrk" }) });
    expect(item.aliases).toEqual(['brk', 'bork', 'b f', 'botrk']);
  });
  it('omits aliases when colloq is empty or missing', () => {
    expect(normalizeItems({ '1': rawItem({ colloq: ';;' }) })[0].aliases).toBeUndefined();
    expect('aliases' in normalizeItems({ '1': rawItem() })[0]).toBe(false);
  });
});

describe('normalizeItems', () => {
  it('merges stats object and description stats', () => {
    const [item] = normalizeItems({ '1': rawItem() });
    expect(item.stats.attackDamage).toBe(40);
    expect(item.stats.abilityHaste).toBe(20);
  });

  it('filters non-buyable, other-map, off-store and champion-locked items', () => {
    const items = normalizeItems({
      '1': rawItem({ name: 'Ok' }),
      '2': rawItem({ name: 'NotPurchasable', gold: { base: 1, total: 1, sell: 1, purchasable: false } }),
      '3': rawItem({ name: 'WrongMap', maps: { '11': false, '12': true } }),
      '4': rawItem({ name: 'NotInStore', inStore: false }),
      '5': rawItem({ name: 'Locked', requiredChampion: 'Foo' }),
      '6': rawItem({ name: 'Ally', requiredAlly: 'Ornn' }),
    });
    expect(items.map((i) => i.name)).toEqual(['Ok']);
  });

  it('drops ARAM-only items but keeps map-11-only and shared items', () => {
    const items = normalizeItems({
      '1': rawItem({ name: 'GuardianLike', maps: { '11': true, '12': true } }),
      '2': rawItem({ name: 'PetLike', maps: { '11': true } }),
      '3': rawItem({ name: 'Shared', maps: { '11': true, '12': true, '453': true } }),
    });
    expect(items.map((i) => i.name).sort()).toEqual(['PetLike', 'Shared']);
  });

  it('excludes mode-specific ids >= 100000', () => {
    const items = normalizeItems({ '3075': rawItem({ name: 'Thornmail' }), '323075': rawItem({ name: 'Thornmail (variant)' }), '667101': rawItem({ name: 'Gamblers Blade' }) });
    expect(items.map((i) => i.id)).toEqual(['3075']);
  });

  it('de-duplicates by name keeping the lowest id', () => {
    const items = normalizeItems({
      '20': rawItem({ name: 'Dup' }),
      '3': rawItem({ name: 'Dup' }),
    });
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe('3');
  });
});

describe('normalizeItems: fully stacked tear items', () => {
  const tearDesc = (n: string) => `<mainText>Landing Abilities grants <scaleMana>3 max Mana</scaleMana>.<br>Transforms into <rarityLegendary>${n}</rarityLegendary> at <scaleMana>360 max Mana</scaleMana>.</mainText>`;
  const hidden = { purchasable: false, base: 0, total: 2900, sell: 0 };
  const data = {
    '3004': rawItem({ name: 'Manamune', description: tearDesc('Muramana'), from: ['1'] }),
    '3042': rawItem({ name: 'Muramana', gold: hidden, inStore: false, specialRecipe: 3004 }),
    '323042': rawItem({ name: 'Muramana', gold: hidden, inStore: false, specialRecipe: 3004 }),
    '3865': rawItem({ name: 'World Atlas', description: 'quest item' }),
    '3866': rawItem({ name: 'Runic Compass', gold: hidden, inStore: false, specialRecipe: 3865 }),
    '3042b': rawItem({ name: 'Wrong', gold: hidden, inStore: false, specialRecipe: 3004 }),
    '3050': rawItem({ name: 'Other', gold: hidden, inStore: false, maps: { '12': true }, specialRecipe: 3004 }),
  };

  it('includes the transformed item with transformsFrom and excludes quest items, mode copies and name mismatches', () => {
    const items = normalizeItems(data);
    expect(items.map((i) => i.name).sort()).toEqual(['Manamune', 'Muramana', 'World Atlas']);
    const m = items.find((i) => i.name === 'Muramana')!;
    expect(m.id).toBe('3042');
    expect(m.transformsFrom).toBe('3004');
    expect(m.roleLock).toBeUndefined();
    expect(items.find((i) => i.name === 'Manamune')!.transformsFrom).toBeUndefined();
  });
});

describe('normalizeRuneTrees', () => {
  const rune = (id: number, name: string) => ({ id, key: name, icon: `i/${name}.png`, name, shortDesc: `s ${name}`, longDesc: `l ${name}` });
  const tree = (id: number, name: string, slots: unknown) => ({ id, key: name, icon: `t/${name}.png`, name, slots });

  it('maps every field', () => {
    const trees = normalizeRuneTrees([
      tree(8000, 'Precision', [{ runes: [rune(1, 'A'), rune(2, 'B')] }, { runes: [rune(3, 'C')] }]),
      tree(8100, 'Domination', [{ runes: [rune(4, 'D')] }]),
    ]);
    expect(trees.map((t) => t.name)).toEqual(['Precision', 'Domination']);
    expect(trees[0].slots.map((s) => s.map((r) => r.id))).toEqual([[1, 2], [3]]);
    expect(trees[0].slots[0][0]).toEqual({ id: 1, key: 'A', icon: 'i/A.png', name: 'A', shortDesc: 's A', longDesc: 'l A' });
    expect(trees[0].icon).toBe('t/Precision.png');
  });

  it('sorts into the in-game order with unknown trees last', () => {
    const trees = normalizeRuneTrees([
      tree(8100, 'Domination', []),
      tree(8300, 'Inspiration', []),
      tree(1, 'Mystery', []),
      tree(8000, 'Precision', []),
      tree(8400, 'Resolve', []),
      tree(8200, 'Sorcery', []),
    ]);
    expect(trees.map((t) => t.name)).toEqual(['Precision', 'Domination', 'Sorcery', 'Resolve', 'Inspiration', 'Mystery']);
  });

  it('skips malformed trees, slots and runes', () => {
    const trees = normalizeRuneTrees([
      null,
      'x',
      { id: 1, key: 'NoSlots', icon: 'i', name: 'NoSlots' },
      { key: 'NoId', icon: 'i', name: 'NoId', slots: [] },
      tree(2, 'Good', [{ runes: [rune(10, 'Ok'), { id: 'bad' }, null] }, { notRunes: true }, null, { runes: [] }]),
    ]);
    expect(trees).toHaveLength(1);
    expect(trees[0].slots).toEqual([[expect.objectContaining({ id: 10 })], []]);
  });

  it('returns an empty list for non-array input', () => {
    expect(normalizeRuneTrees(undefined)).toEqual([]);
    expect(normalizeRuneTrees({})).toEqual([]);
  });
});

describe('normalizeItems: starter flag', () => {
  const tearDesc = '<mainText>Transforms into <rarityLegendary>Muramana</rarityLegendary> at <scaleMana>360 max Mana</scaleMana>.</mainText>';
  const hidden = { purchasable: false, base: 0, total: 2900, sell: 0 };
  const data = {
    '1055': rawItem({ name: "Doran's Blade", tags: ['Lane'], into: ['3600'] }),
    '3600': rawItem({ name: 'Built From Doran', from: ['1055'] }),
    '1036': rawItem({ name: 'Long Sword', tags: ['Lane'], into: ['3601'] }),
    '3601': rawItem({ name: 'Mixed', from: ['1036', '1037'] }),
    '1100': rawItem({ name: 'Missing Into', tags: ['Jungle'], into: ['9999'] }),
    '1101': rawItem({ name: 'No Lane Tag', tags: ['Armor'] }),
    '1102': rawItem({ name: 'Built', tags: ['Lane'], from: ['1036'] }),
    '3004': rawItem({ name: 'Manamune', description: tearDesc, tags: ['Lane'], from: ['1'] }),
    '3042': rawItem({ name: 'Muramana', gold: hidden, inStore: false, specialRecipe: 3004, tags: ['Lane'] }),
  };
  const byName = (n: string) => normalizeItems(data).find((i) => i.name === n)!;
  it('flags items built into only by themselves', () => {
    expect(byName("Doran's Blade").starter).toBe(true);
    expect(byName('Missing Into').starter).toBe(true);
  });
  it('does not flag shared components, items without Lane/Jungle, items with a recipe, or transformed items', () => {
    expect(byName('Long Sword').starter).toBeUndefined();
    expect(byName('No Lane Tag').starter).toBeUndefined();
    expect(byName('Built').starter).toBeUndefined();
    expect(byName('Muramana').transformsFrom).toBe('3004');
    expect(byName('Muramana').starter).toBeUndefined();
  });
});
