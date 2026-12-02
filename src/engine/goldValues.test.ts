import { describe, expect, it } from 'vitest';
import type { StatBlock } from '../types';
import { makeItem } from './fixtures';
import { emptyStats } from './stats';
import { DEFAULT_GOLD_VALUES, GOLD_REFERENCES, deriveGoldValues, deriveGoldValuesReport, goldEfficiency, goldEfficiencyWithPassives, outdatedStatsOf, statGoldValue } from './goldValues';

const refs = [
  makeItem('Long Sword', 350, { attackDamage: 10 }),
  makeItem('Dagger', 250, { bonusAttackSpeed: 0.1 }),
  makeItem('Boots', 300, { moveSpeed: 25 }),
];

describe('deriveGoldValues', () => {
  it('derives gold per point from reference items', () => {
    const v = deriveGoldValues(refs);
    expect(v.attackDamage).toBe(35);
    expect(v.bonusAttackSpeed).toBeCloseTo(2500);
    expect(v.moveSpeed).toBe(12);
  });
  it('re-derives when a reference price changes', () => {
    const v = deriveGoldValues([makeItem('Long Sword', 400, { attackDamage: 10 })]);
    expect(v.attackDamage).toBe(40);
  });
  it('falls back to defaults when reference items are missing', () => {
    expect(deriveGoldValues([])).toEqual(DEFAULT_GOLD_VALUES);
  });
});

describe('residual derivation', () => {
  const base = [
    makeItem('Long Sword', 350, { attackDamage: 10 }),
    makeItem('Boots', 300, { moveSpeed: 25 }),
    makeItem('Glowing Mote', 250, { abilityHaste: 5 }),
    makeItem('Ruby Crystal', 400, { hp: 150 }),
  ];
  it('derives ability haste from Glowing Mote', () => {
    expect(deriveGoldValues([makeItem('Glowing Mote', 300, { abilityHaste: 5 })]).abilityHaste).toBe(60);
    expect(deriveGoldValues(base).abilityHaste).toBe(50);
  });
  it('lethality = (cost - AD value) / lethality', () => {
    const v = deriveGoldValues([...base, makeItem('Serrated Dirk', 1100, { attackDamage: 30, lethality: 10 })]);
    expect(v.lethality).toBeCloseTo((1100 - 30 * 35) / 10);
  });
  it('lifeSteal in gold per fraction', () => {
    const v = deriveGoldValues([...base, makeItem('Vampiric Scepter', 900, { attackDamage: 15, lifeSteal: 0.07 })]);
    expect(v.lifeSteal).toBeCloseTo((900 - 15 * 35) / 0.07);
  });
  it('armor pen percent, magic pen flat and percent', () => {
    const v = deriveGoldValues([
      ...base,
      makeItem('Last Whisper', 1300, { attackDamage: 20, armorPenPercent: 0.18 }),
      makeItem("Sorcerer's Shoes", 1100, { moveSpeed: 45, magicPenFlat: 18 }),
      makeItem('Blighting Jewel', 1250, { abilityPower: 25, magicPenPercent: 0.13 }),
    ]);
    expect(v.armorPenPercent).toBeCloseTo((1300 - 700) / 0.18);
    expect(v.magicPenFlat).toBeCloseTo((1100 - 45 * 12) / 18);
    expect(v.magicPenPercent).toBeCloseTo((1250 - 25 * 20) / 0.13);
  });
  it('omnivamp, heal and shield power, tenacity, move speed percent', () => {
    const v = deriveGoldValues([
      ...base,
      makeItem('Gluttonous Greaves', 1000, { moveSpeed: 45, omnivamp: 0.06 }),
      makeItem('Forbidden Idol', 800, { abilityHaste: 5, healShieldPower: 0.1 }),
      makeItem("Mercury's Treads", 1100, { moveSpeed: 45, magicResist: 25, tenacity: 0.3 }),
      makeItem('Rectrix', 700, { moveSpeedPercent: 0.1 }),
    ]);
    expect(v.omnivamp).toBeCloseTo((1000 - 45 * 12) / 0.06);
    expect(v.healShieldPower).toBeCloseTo((800 - 5 * 50) / 0.1);
    expect(v.tenacity).toBeCloseTo((1100 - 45 * 12 - 25 * 20) / 0.3);
    expect(v.moveSpeedPercent).toBeCloseTo(7000);
  });
  it('uses values derived by earlier references (ordering dependency)', () => {
    const dirk = makeItem('Serrated Dirk', 1100, { attackDamage: 30, lethality: 10 });
    expect(deriveGoldValues([makeItem('Long Sword', 300, { attackDamage: 10 }), dirk]).lethality).toBeCloseTo(20);
    expect(deriveGoldValues([makeItem('Long Sword', 200, { attackDamage: 10 }), dirk]).lethality).toBeCloseTo(50);
  });
  it('falls back when the reference item is missing', () => {
    const v = deriveGoldValues(base);
    expect(v.lethality).toBe(DEFAULT_GOLD_VALUES.lethality);
    expect(v.omnivamp).toBe(DEFAULT_GOLD_VALUES.omnivamp);
  });
  it('falls back when residual <= 0', () => {
    const v = deriveGoldValues([...base, makeItem('Serrated Dirk', 1000, { attackDamage: 30, lethality: 10 })]);
    expect(v.lethality).toBe(DEFAULT_GOLD_VALUES.lethality);
  });
  it('falls back when target amount is 0', () => {
    const v = deriveGoldValues([makeItem('Serrated Dirk', 1000, { attackDamage: 10 })]);
    expect(v.lethality).toBe(DEFAULT_GOLD_VALUES.lethality);
  });
});

describe('gold efficiency', () => {
  const values = deriveGoldValues(refs);
  it('reference item is exactly 100 % efficient', () => {
    expect(goldEfficiency(refs[0], values)).toBeCloseTo(100);
    expect(goldEfficiency(refs[1], values)).toBeCloseTo(100);
  });
  it('sums stat gold values', () => {
    const item = makeItem('X', 1000, { attackDamage: 20, bonusAttackSpeed: 0.2 });
    expect(statGoldValue(item.stats, values)).toBeCloseTo(700 + 500);
    expect(goldEfficiency(item, values)).toBeCloseTo(120);
  });
  it('ignores unvalued stats and handles free items', () => {
    const item = makeItem('Y', 1000, { goldPer10: 3 });
    expect(goldEfficiency(item, values)).toBe(0);
    expect(goldEfficiency(makeItem('Free', 0, { attackDamage: 5 }), values)).toBe(0);
  });
});

describe('deriveGoldValuesReport', () => {
  /** Consistent item set where every reference is valid (cost = sum of defaults). */
  const full = [
    makeItem('Long Sword', 350, { attackDamage: 10 }),
    makeItem('Serrated Dirk', 1100, { attackDamage: 30, lethality: 10 }),
    makeItem('Dagger', 250, { bonusAttackSpeed: 0.1 }),
  ];
  const onlyFor = (names: string[]) => (r: { referenceName: string }) => names.includes(r.referenceName);

  it('has no fallbacks when all references are present (only absent ones are reported)', () => {
    const items = GOLD_REFERENCES.map((r) => makeItem(r.name, 1000, { [r.stat]: 1 }));
    const report = deriveGoldValuesReport(items);
    expect(report.fallbacks).toEqual([]);
    expect(report.approximations).toEqual([]);
  });
  it('deriveGoldValues returns report.values', () => {
    expect(deriveGoldValues(full)).toEqual(deriveGoldValuesReport(full).values);
  });
  it('reports item-missing with the fallback value used', () => {
    const r = deriveGoldValuesReport([]);
    const f = r.fallbacks.find((x) => x.stat === 'attackDamage');
    expect(f).toEqual({ stat: 'attackDamage', referenceName: 'Long Sword', reason: 'item-missing', fallbackValue: 35 });
    expect(r.fallbacks).toHaveLength(GOLD_REFERENCES.length);
    expect(r.approximations).toEqual([]);
  });
  it('reports stat-missing', () => {
    const r = deriveGoldValuesReport([makeItem('Long Sword', 350, { armor: 10 })]);
    expect(r.fallbacks.find((x) => x.stat === 'attackDamage')?.reason).toBe('stat-missing');
    expect(r.values.attackDamage).toBe(35);
  });
  it('reports non-positive when cost is 0 or the residual is <= 0', () => {
    expect(deriveGoldValuesReport([makeItem('Long Sword', 0, { attackDamage: 10 })]).fallbacks.find((x) => x.stat === 'attackDamage')?.reason).toBe('non-positive');
    const r = deriveGoldValuesReport([...full.slice(0, 1), makeItem('Serrated Dirk', 500, { attackDamage: 30, lethality: 10 })]);
    const f = r.fallbacks.find((x) => x.stat === 'lethality');
    expect(f).toMatchObject({ reason: 'non-positive', fallbackValue: 30, referenceName: 'Serrated Dirk' });
    expect(r.values.lethality).toBe(30);
  });
  it('flags derived values that subtracted a fallback stat as approximate (value stays derived)', () => {
    const r = deriveGoldValuesReport(full.slice(1, 2)); // Long Sword missing
    expect(r.fallbacks.some(onlyFor(['Long Sword']))).toBe(true);
    const a = r.approximations.find((x) => x.stat === 'lethality');
    expect(a).toEqual({ stat: 'lethality', referenceName: 'Serrated Dirk', dependsOn: ['attackDamage'], notDerived: [], derivedValue: (1100 - 30 * 35) / 10 });
    expect(r.values.lethality).toBe(a!.derivedValue);
    expect(r.fallbacks.some((x) => x.stat === 'lethality')).toBe(false);
  });
  it('does not flag approximate when the fallback stat is not on the residual item', () => {
    const r = deriveGoldValuesReport([makeItem('Dagger', 250, { bonusAttackSpeed: 0.1 })]);
    expect(r.approximations).toEqual([]);
  });
});

describe('outdatedStatsOf', () => {
  const report = deriveGoldValuesReport([makeItem('Serrated Dirk', 1100, { attackDamage: 30, lethality: 10 })]);
  it('lists non-zero fallback and approximate stats of the item', () => {
    const item = makeItem('X', 1000, { attackDamage: 10, lethality: 5, armor: 0 });
    const out = outdatedStatsOf(item, report);
    expect(out).toContain('attackDamage');
    expect(out).toContain('lethality');
    expect(out).not.toContain('armor');
  });
  it('is empty for items without affected stats or for a clean report', () => {
    expect(outdatedStatsOf(makeItem('Y', 100, { goldPer10: 3 }), report)).toEqual([]);
    expect(outdatedStatsOf(makeItem('Z', 100, { attackDamage: 3 }), { fallbacks: [], approximations: [] })).toEqual([]);
  });
});

describe('not-yet-derived dependencies', () => {
  const pure = [
    makeItem('Long Sword', 350, { attackDamage: 10 }),
    makeItem('Serrated Dirk', 1100, { attackDamage: 30, lethality: 10 }),
  ];
  it('flags a residual that subtracts a stat derived only later (or never)', () => {
    const r = deriveGoldValuesReport([pure[0], makeItem('Serrated Dirk', 1500, { attackDamage: 30, lethality: 10, tenacity: 0.2 })]);
    const a = r.approximations.find((x) => x.stat === 'lethality');
    expect(a?.dependsOn).toEqual(['tenacity']);
    expect(a?.notDerived).toEqual(['tenacity']);
    expect(r.fallbacks.some((f) => f.stat === 'lethality')).toBe(false);
  });
  it('real reference ordering: realistic reference items (with their real extra stats) give no fallbacks or approximations', () => {
    // [name, cost, stats] keyed by name (not index) so reordering GOLD_REFERENCES is caught.
    const fixtures: Record<string, [number, Partial<StatBlock>]> = {
      'Long Sword': [350, { attackDamage: 10 }],
      'Amplifying Tome': [435, { abilityPower: 20 }],
      'Cloth Armor': [300, { armor: 15 }],
      'Null-Magic Mantle': [450, { magicResist: 25 }],
      'Ruby Crystal': [400, { hp: 150 }],
      'Sapphire Crystal': [350, { mana: 250 }],
      Dagger: [300, { bonusAttackSpeed: 0.12 }],
      'Cloak of Agility': [600, { critChance: 0.15 }],
      Boots: [300, { moveSpeed: 25 }],
      'Glowing Mote': [250, { abilityHaste: 5 }],
      'Rejuvenation Bead': [150, { baseHpRegenPercent: 0.5 }],
      'Faerie Charm': [125, { baseManaRegenPercent: 0.5 }],
      'Serrated Dirk': [1100, { attackDamage: 20, lethality: 10 }],
      'Vampiric Scepter': [900, { attackDamage: 15, lifeSteal: 0.07 }],
      'Last Whisper': [1300, { attackDamage: 20, armorPenPercent: 0.18 }],
      "Sorcerer's Shoes": [1100, { moveSpeed: 45, magicPenFlat: 18 }],
      'Blighting Jewel': [1250, { abilityPower: 25, magicPenPercent: 0.13 }],
      'Gluttonous Greaves': [1000, { moveSpeed: 45, omnivamp: 0.06 }],
      'Forbidden Idol': [800, { healShieldPower: 0.08, baseManaRegenPercent: 0.5 }],
      "Mercury's Treads": [1100, { magicResist: 20, moveSpeed: 45, tenacity: 0.3 }],
      Rectrix: [1000, { attackDamage: 15, moveSpeedPercent: 0.08 }],
    };
    expect(Object.keys(fixtures).sort()).toEqual(GOLD_REFERENCES.map((r) => r.name).sort());
    const items = GOLD_REFERENCES.map((ref) => makeItem(ref.name, ...fixtures[ref.name]));
    const r = deriveGoldValuesReport(items);
    expect(r.fallbacks).toEqual([]);
    expect(r.approximations).toEqual([]);
  });
});

describe('goldEfficiencyWithPassives', () => {
  const item = makeItem('X', 1000, { abilityPower: 10 });
  const values = { abilityPower: 20, mana: 1, hp: 2 };
  const none = emptyStats();
  it('equals plain efficiency without passive stats', () => {
    expect(goldEfficiencyWithPassives(item, none, values)).toBeCloseTo(goldEfficiency(item, values));
  });
  it('unvalued stats do not change it', () => {
    expect(goldEfficiencyWithPassives(item, { ...none, manaRegen: 25, basicAbilityHaste: 25, hpRegen: 4 }, values)).toBeCloseTo(goldEfficiency(item, values));
  });
  it('mana, AP and HP count', () => {
    const e = goldEfficiencyWithPassives(item, { ...none, mana: 300, abilityPower: 30, hp: 100 }, values);
    expect(e).toBeCloseTo(((10 * 20 + 300 + 30 * 20 + 200) / 1000) * 100);
  });
  it('is 0 for free items', () => {
    expect(goldEfficiencyWithPassives(makeItem('F', 0, { abilityPower: 10 }), none, values)).toBe(0);
  });
});
