import { describe, expect, it } from 'vitest';
import type { Ability, Champion, Item, StatBlock } from '../types';
import { buildChampionAbilities } from './abilityParser';
import { annieFixture } from './abilityFixtures';
import { calculateBuild } from './build';
import type { ShieldLine } from './itemEffects';
import {
  abilityDamageRows, autoAttackAgainst, combatStats, ehpAgainst, makeSide, matchup, physicalResistAgainst, type CombatStats,
} from './matchup';
import { applyMoveSpeedSoftCap } from './moveSpeed';
import { emptyStats } from './stats';

const annie = buildChampionAbilities({ championId: 'Annie', version: '1', patchFolder: '16.23', dd: annieFixture.dd, cd: annieFixture.cd });
const stats = (p: Partial<StatBlock>): StatBlock => ({ ...emptyStats(), ...p });
const combat = (p: Partial<StatBlock>, as = 1): CombatStats => ({ total: stats(p), attackSpeed: as });
const shield = (type: ShieldLine['type'], final: number): ShieldLine => ({ id: type + final, itemName: 'X', name: 'X', type, raw: final, final, scaled: true, lowHealth: false });

const champion: Champion = {
  id: 'Test', key: '1', name: 'Test', title: '', tags: [], image: 'Test.png',
  stats: {
    base: { hp: 600, mana: 100, hpRegen: 1, manaRegen: 1, armor: 30, magicResist: 30, attackDamage: 60, attackSpeed: 0.7, moveSpeed: 345, attackRange: 125, critChance: 0 },
    perLevel: { hp: 100, mana: 0, hpRegen: 0, manaRegen: 0, armor: 4, magicResist: 1.3, attackDamage: 3, attackSpeed: 0.02 },
  },
};

describe('combatStats', () => {
  const result = calculateBuild(champion, 9, [] as Item[]);
  it('adds the buff contribution to the situational total and recomputes attack speed', () => {
    const c = combatStats(result, stats({ attackDamage: 10, bonusAttackSpeed: 0.5 }));
    expect(c.total.attackDamage).toBeCloseTo(result.situationalTotal.attackDamage + 10, 6);
    expect(c.attackSpeed).toBeCloseTo(champion.stats.base.attackSpeed * (1 + result.situationalTotal.bonusAttackSpeed + 0.5), 6);
  });
  it('caps attack speed', () => {
    expect(combatStats(result, stats({ bonusAttackSpeed: 9 })).attackSpeed).toBe(2.5);
  });
  it('recomputes move speed with the soft cap', () => {
    const base = combatStats(result, emptyStats());
    expect(base.total.moveSpeed).toBeCloseTo(result.situationalTotal.moveSpeed, 6);
    const c = combatStats(result, stats({ moveSpeedPercent: 0.5 }));
    const raw = (result.situationalTotal.moveSpeed / (1 + result.situationalTotal.moveSpeedPercent)) * (1 + result.situationalTotal.moveSpeedPercent + 0.5);
    expect(c.total.moveSpeed).toBeCloseTo(applyMoveSpeedSoftCap(raw), 4);
  });
  it('zero contribution equals the situational values', () => {
    const c = combatStats(result, emptyStats());
    expect(c.attackSpeed).toBeCloseTo(result.situationalAttackSpeed, 6);
    expect(c.total.hp).toBe(result.situationalTotal.hp);
  });
});

describe('ehpAgainst', () => {
  it('plain resists without penetration', () => {
    const e = ehpAgainst(stats({ hp: 1000, armor: 100, magicResist: 50 }), emptyStats());
    expect(e.physical).toBeCloseTo(2000, 6);
    expect(e.magic).toBeCloseTo(1500, 6);
    expect(e.true).toBe(1000);
    expect(e.physicalMultiplier).toBeCloseTo(0.5, 6);
    expect(e.magicMultiplier).toBeCloseTo(100 / 150, 6);
  });
  it('percent penetration first, then flat', () => {
    const e = ehpAgainst(stats({ hp: 1000, armor: 100, magicResist: 100 }), stats({ armorPenPercent: 0.3, lethality: 20, magicPenPercent: 0.4, magicPenFlat: 10 }));
    expect(e.effectiveArmor).toBeCloseTo(50, 6);
    expect(e.physical).toBeCloseTo(1500, 6);
    expect(e.effectiveMagicResist).toBeCloseTo(50, 6);
  });
  it('penetration larger than the resist stops at 0, never negative', () => {
    const e = ehpAgainst(stats({ hp: 1000, armor: 40 }), stats({ lethality: 100 }));
    expect(e.effectiveArmor).toBe(0);
    expect(e.physical).toBe(1000);
  });
  it('zero resist stays zero; negative resist is not reduced by penetration and raises damage taken', () => {
    expect(ehpAgainst(stats({ hp: 1000, armor: 0 }), stats({ lethality: 30 })).physical).toBe(1000);
    const e = ehpAgainst(stats({ hp: 1000, armor: -100 }), stats({ lethality: 30, armorPenPercent: 0.5 }));
    expect(e.effectiveArmor).toBe(-100);
    expect(e.physical).toBeCloseTo(1000 / 1.5, 6); // multiplier 2 - 100/200 = 1.5
  });
  it('shields: type specific and "all" for both', () => {
    const e = ehpAgainst(stats({ hp: 1000, armor: 100, magicResist: 0 }), emptyStats(), [shield('physical', 100), shield('magic', 200), shield('all', 50)]);
    expect(e.physicalWithShields).toBeCloseTo(1150 * 2, 6);
    expect(e.magicWithShields).toBeCloseTo(1250, 6);
    expect(e.physical).toBeCloseTo(2000, 6);
    expect(e.trueWithShields).toBe(1050);
  });
});

describe('autoAttackAgainst', () => {
  it('averages crit and applies armor and penetration', () => {
    const a = autoAttackAgainst(combat({ attackDamage: 100, critChance: 0.5, critDamage: 1.75, lethality: 20 }, 2), stats({ armor: 120 }));
    expect(a.perHit).toBeCloseTo(137.5, 6);
    expect(a.perHitAfterArmor).toBeCloseTo(137.5 * 0.5, 6);
    expect(a.dps).toBeCloseTo(275, 6);
    expect(a.dpsAfterArmor).toBeCloseTo(137.5, 6);
  });
  it('crit chance above 100 % is capped', () => {
    const a = autoAttackAgainst(combat({ attackDamage: 100, critChance: 1.6, critDamage: 2 }), emptyStats());
    expect(a.perHit).toBeCloseTo(200, 6);
  });
  it('negative armor increases the damage', () => {
    const a = autoAttackAgainst(combat({ attackDamage: 100 }), stats({ armor: -100 }));
    expect(a.perHitAfterArmor).toBeCloseTo(150, 6);
  });
});

describe('physicalResistAgainst', () => {
  it('uses lethality and percent penetration of the attacker', () => {
    expect(physicalResistAgainst(stats({ armor: 100 }), stats({ lethality: 10 }))).toBe(90);
  });
});

describe('abilityDamageRows', () => {
  const result = calculateBuild(champion, 9, [] as Item[]);
  const side = (ap: number, ranks: Partial<Record<'Q' | 'W' | 'E' | 'R', number>>, abilities: Ability[] | null = annie.abilities, magicPen = 0) =>
    makeSide(result, combat({ abilityPower: ap, magicPenFlat: magicPen }), abilities, ranks, 1);
  const defender = stats({ hp: 2000, magicResist: 100, armor: 50 });

  it('uses learned abilities only, with damage after resist and percent of HP', () => {
    const rows = abilityDamageRows(side(100, { Q: 3 }), defender);
    const q = rows.find((r) => r.slot === 'Q')!;
    expect(q.perCast).toBeCloseTo(250, 6);
    expect(q.perCastAfterResist).toBeCloseTo(125, 6);
    expect(q.fractionOfHp).toBeCloseTo(125 / 2000, 6);
    expect(q.dps).toBeCloseTo(62.5, 6);
    expect(q.dpsAfterResist).toBeCloseTo(31.25, 6);
    expect(q.typeUnknown).toBe(false);
    expect(rows.some((r) => r.slot === 'W')).toBe(false);
  });
  it('rank 0 gives no row; penetration beyond the resist removes the reduction', () => {
    expect(abilityDamageRows(side(100, { Q: 0 }), defender).find((r) => r.slot === 'Q')).toBeUndefined();
    const q = abilityDamageRows(side(100, { Q: 3 }, annie.abilities, 200), defender).find((r) => r.slot === 'Q')!;
    expect(q.perCastAfterResist).toBeCloseTo(250, 6);
  });
  it('no abilities loaded gives no rows', () => {
    expect(abilityDamageRows(side(100, { Q: 3 }, null), defender)).toEqual([]);
  });
  it('true damage and unknown types are not reduced', () => {
    const q = annie.abilities.find((a) => a.slot === 'Q')!;
    const trueQ: Ability = { ...q, values: q.values.map((v) => (v.kind === 'damage' ? { ...v, damageType: 'true' as const } : v)) };
    const t = abilityDamageRows(side(100, { Q: 3 }, [trueQ]), defender)[0]!;
    expect(t.perCastAfterResist).toBeCloseTo(t.perCast, 6);
    const unknownQ: Ability = { ...q, values: q.values.map((v) => (v.kind === 'damage' ? { ...v, damageType: undefined } : v)) };
    const u = abilityDamageRows(side(100, { Q: 3 }, [unknownQ]), defender)[0]!;
    expect(u.typeUnknown).toBe(true);
    expect(u.perCastAfterResist).toBeCloseTo(u.perCast, 6);
  });
  it('zero defender HP does not divide by zero', () => {
    expect(abilityDamageRows(side(100, { Q: 3 }), stats({ hp: 0 }))[0]!.fractionOfHp).toBe(0);
  });
});

describe('matchup', () => {
  const result = calculateBuild(champion, 9, [] as Item[]);
  const mk = (p: Partial<StatBlock>, shields: ShieldLine[] = []) => ({ ...makeSide(result, combat({ hp: 1000, armor: 50, ...p }), null, {}, 1), shields });
  it('computes both directions with the right penetration and shields', () => {
    const a = mk({ attackDamage: 100, lethality: 50 });
    const b = mk({ attackDamage: 200, armor: 100 }, [shield('all', 500)]);
    const m = matchup(a, b);
    expect(m.aToB.autoAttack.perHitAfterArmor).toBeCloseTo(100 * 100 / 150, 6); // 100 armor - 50 lethality
    expect(m.bToA.autoAttack.perHitAfterArmor).toBeCloseTo(200 * 100 / 150, 6); // 50 armor, no pen
    expect(m.aToB.defenderEhp.physicalWithShields).toBeCloseTo(1500 * 1.5, 6);
    expect(m.bToA.defenderEhp.physicalWithShields).toBeCloseTo(1000 * 1.5, 6);
  });
});
