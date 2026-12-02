import { describe, expect, it } from 'vitest';
import { calculateBuild } from './build';
import { makeItem, testChampion } from './fixtures';
import { sumItemStats, totalGold } from './items';
import { DD_ITEM } from './itemEffects.fixtures';
import { emptyRunePage } from './runes';
import { emptyStackInputs } from './stacks';

describe('sumItemStats / totalGold', () => {
  const a = makeItem('A', 1000, { attackDamage: 40, bonusAttackSpeed: 0.2 });
  const b = makeItem('B', 2000, { attackDamage: 20, hp: 300, critDamage: 0.3 });
  it('sums every stat', () => {
    const s = sumItemStats([a, b]);
    expect(s.attackDamage).toBe(60);
    expect(s.bonusAttackSpeed).toBeCloseTo(0.2);
    expect(s.hp).toBe(300);
    expect(s.critDamage).toBeCloseTo(0.3);
  });
  it('sums gold and handles an empty build', () => {
    expect(totalGold([a, b])).toBe(3000);
    expect(sumItemStats([]).attackDamage).toBe(0);
    expect(totalGold([])).toBe(0);
  });
});

describe('calculateBuild', () => {
  it('with no items equals champion stats', () => {
    const r = calculateBuild(testChampion, 1, []);
    expect(r.total.hp).toBe(600);
    expect(r.attackSpeed).toBeCloseTo(0.7);
    expect(r.totalGold).toBe(0);
  });

  it('adds item stats to champion stats at level', () => {
    const r = calculateBuild(testChampion, 18, [makeItem('Armor', 800, { armor: 40, hp: 200 })]);
    expect(r.base.armor).toBeCloseTo(30 + 4 * 17);
    expect(r.total.armor).toBeCloseTo(30 + 4 * 17 + 40);
    expect(r.total.hp).toBeCloseTo(600 + 1700 + 200);
    expect(r.totalGold).toBe(800);
  });

  it('computes move speed as (base + flat) * (1 + percent)', () => {
    const r = calculateBuild(testChampion, 1, [
      makeItem('Boots', 300, { moveSpeed: 25 }),
      makeItem('Y', 2800, { moveSpeedPercent: 0.04 }),
      makeItem('Z', 2800, { moveSpeedPercent: 0.04 }),
    ]);
    expect(r.total.moveSpeed).toBeCloseTo((340 + 25) * 1.08);
  });

  it("applies move speed soft caps", () => {
    const r = calculateBuild(testChampion, 1, [makeItem("Fast", 1000, { moveSpeed: 200 })]);
    // raw 540 -> 475 + 50 * 0.5
    expect(r.moveSpeedUncapped).toBeCloseTo(540);
    expect(r.total.moveSpeed).toBeCloseTo(500);
  });

  it('combines level and item attack speed and caps at 2.5', () => {
    const one = calculateBuild(testChampion, 1, [makeItem('AS', 1000, { bonusAttackSpeed: 0.5 })]);
    expect(one.attackSpeed).toBeCloseTo(0.7 * 1.5);
    const many = calculateBuild(testChampion, 18, [makeItem('AS', 1000, { bonusAttackSpeed: 5 })]);
    expect(many.attackSpeed).toBe(2.5);
    expect(many.attackSpeedUncapped).toBeGreaterThan(2.5);
  });

  it('applies base regen percent bonus', () => {
    const r = calculateBuild(testChampion, 1, [makeItem('R', 500, { baseHpRegenPercent: 1, hpRegen: 2 })]);
    expect(r.total.hpRegen).toBeCloseTo(5 * 2 + 2);
  });

  it('computes derived metrics from totals', () => {
    const r = calculateBuild(testChampion, 1, [
      makeItem('IE', 3500, { attackDamage: 75, critChance: 0.25, critDamage: 0.3, armor: 70 }),
    ]);
    expect(r.derived.ehpPhysical).toBeCloseTo(600 * (1 + 100 / 100));
    expect(r.derived.ehpMagic).toBeCloseTo(600 * 1.32);
    expect(r.derived.damageReductionPhysical).toBeCloseTo(0.5);
    // AD 135, AS 0.7, crit 25 %, crit dmg 2.05
    expect(r.derived.autoAttackDps).toBeCloseTo(135 * 0.7 * (1 + 0.25 * 1.05));
  });
});

describe('calculateBuild with a rune page', () => {
  const page = (shardIds: (string | null)[]) => ({ ...emptyRunePage(), shardIds });

  it('is unchanged without a page or with no shards', () => {
    const item = makeItem('A', 1000, { attackDamage: 40, moveSpeedPercent: 0.04 });
    const plain = calculateBuild(testChampion, 11, [item]);
    const none = calculateBuild(testChampion, 11, [item], emptyRunePage());
    expect(none.total).toEqual(plain.total);
    expect(none.attackSpeed).toBe(plain.attackSpeed);
    expect(plain.runes.hp).toBe(0);
    expect(plain.runes.attackDamage).toBe(0);
  });

  it('adds shards as a separate block and to the total', () => {
    const r = calculateBuild(testChampion, 1, [], page(['adaptive', null, 'health']));
    expect(r.runes.attackDamage).toBe(5.4);
    expect(r.runes.hp).toBe(65);
    expect(r.total.attackDamage).toBeCloseTo(65.4);
    expect(r.total.hp).toBe(665);
    expect(r.items.hp).toBe(0);
  });

  it('scales the health scaling shard by level', () => {
    expect(calculateBuild(testChampion, 1, [], page([null, 'healthScaling', null])).runes.hp).toBe(10);
    expect(calculateBuild(testChampion, 18, [], page([null, 'healthScaling', null])).runes.hp).toBe(180);
  });

  it('decides adaptive from the items (AP items -> AP) and from the Mage tie rule', () => {
    const ap = calculateBuild(testChampion, 1, [makeItem('AP', 1000, { abilityPower: 80 })], page(['adaptive', null, null]));
    expect(ap.runes.abilityPower).toBe(9);
    expect(ap.runes.attackDamage).toBe(0);
    const mage = { ...testChampion, tags: ['Mage'] };
    expect(calculateBuild(mage, 1, [], page(['adaptive', 'adaptive', null])).runes.abilityPower).toBe(18);
    expect(calculateBuild(testChampion, 1, [], page(['adaptive', 'adaptive', null])).runes.attackDamage).toBeCloseTo(10.8);
  });

  it('feeds shard move speed % into the move speed formula', () => {
    const r = calculateBuild(testChampion, 1, [makeItem('Boots', 300, { moveSpeed: 25, moveSpeedPercent: 0.04 })], page([null, 'moveSpeed', null]));
    expect(r.total.moveSpeed).toBeCloseTo((340 + 25) * (1 + 0.04 + 0.025));
  });

  it('feeds shard attack speed into the attack speed formula', () => {
    const r = calculateBuild(testChampion, 1, [makeItem('AS', 1000, { bonusAttackSpeed: 0.4 })], page(['attackSpeed', null, null]));
    expect(r.attackSpeed).toBeCloseTo(0.7 * 1.5);
    expect(r.total.bonusAttackSpeed).toBeCloseTo(0.5);
  });

  it('adds haste and tenacity', () => {
    const r = calculateBuild(testChampion, 1, [], page(['abilityHaste', null, 'tenacity']));
    expect(r.total.abilityHaste).toBe(8);
    expect(r.total.tenacity).toBeCloseTo(0.15);
  });
});

describe('calculateBuild with Revitalize', () => {
  const rev = { id: 8453, key: 'Revitalize', name: 'Revitalize', icon: 'r.png', shortDesc: '', longDesc: 'Gain 5% Heal and Shield Power.<br><br>Heals and shields you cast or receive are 10% stronger on targets below 40% health.' };
  const trees = [{ id: 1, key: 'Resolve', name: 'Resolve', icon: 't.png', slots: [[], [], [rev], []] }];
  const page = { ...emptyRunePage(), primaryTreeId: 1, primaryRuneIds: [null, 8453, null] };
  const stacks = { inputs: emptyStackInputs(), runeTrees: trees };

  it('adds healShieldPower to the runes block and, with items, to the total', () => {
    const idol = makeItem('Idol', 800, { healShieldPower: 0.08 });
    const r = calculateBuild(testChampion, 5, [idol], page, stacks);
    expect(r.runes.healShieldPower).toBeCloseTo(0.05);
    expect(r.total.healShieldPower).toBeCloseTo(0.13);
  });
  it('keeps the old behaviour when the trees are omitted', () => {
    expect(calculateBuild(testChampion, 5, [], page).runes.healShieldPower).toBe(0);
  });
  it('applies the low-health bonus to Lifeline shields only', () => {
    const maw = makeItem('Maw', 3100, { attackDamage: 60 }, { id: '3156', name: 'Maw of Malmortius', description: DD_ITEM['3156'].description });
    const bt = makeItem('BT', 3400, { attackDamage: 80 }, { id: '3072', name: 'Bloodthirster', description: DD_ITEM['3072'].description });
    const idol = makeItem('Idol', 800, { healShieldPower: 0.08 });
    const items = [maw, bt, idol];
    const without = calculateBuild(testChampion, 5, items);
    const withRev = calculateBuild(testChampion, 5, items, page, stacks);
    expect(withRev.extras.lowHealthHealShieldAmp).toBeCloseTo(0.1);
    expect(without.extras.lowHealthHealShieldAmp).toBe(0);
    const m0 = without.shields.find((s) => s.id === '3156:lifeline')!;
    const m1 = withRev.shields.find((s) => s.id === '3156:lifeline')!;
    expect(m1.lowHealth).toBe(true);
    expect(m1.final).toBeCloseTo(m0.raw * 1.13 * 1.1);
    const b1 = withRev.shields.find((s) => s.id === '3072:ichorshield')!;
    expect(b1.lowHealth).toBe(false);
    expect(b1.final).toBe(without.shields.find((s) => s.id === '3072:ichorshield')!.final);
  });
});

describe('attack speed ratio in calculateBuild', () => {
  it('uses the champion ratio for bonus attack speed', () => {
    const c = { ...testChampion, stats: { ...testChampion.stats, base: { ...testChampion.stats.base, attackSpeed: 0.7, attackSpeedRatio: 0.6 } } };
    const r = calculateBuild(c, 1, []);
    expect(r.attackSpeedRatio).toBe(0.6);
    expect(r.attackSpeed).toBeCloseTo(0.7 + 0.6 * r.total.bonusAttackSpeed, 10);
  });
});
