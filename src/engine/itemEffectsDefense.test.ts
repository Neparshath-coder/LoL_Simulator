import { describe, expect, it } from 'vitest';
import type { Item, StatBlock } from '../types';
import { buildChampionAbilities } from './abilityParser';
import { annieFixture } from './abilityFixtures';
import { calculateBuild } from './build';
import { championStatsAtLevel } from './champion';
import { makeItem, testChampion } from './fixtures';
import { DD_ITEM } from './itemEffects.fixtures';
import * as fx from './itemEffects';
import { abilityDamageRows, autoAttackAgainst, combatStats, ehpAgainst, makeSide, matchup, type CombatStats } from './matchup';
import { emptyStats } from './stats';

/** Item with the real Data Dragon id, name and description and hand-picked stats. */
function real(id: string, stats: Partial<StatBlock> = {}, description?: string): Item {
  const dd = DD_ITEM[id]!;
  return makeItem(dd.name, 1000, stats, { id, name: dd.name, description: description ?? dd.description });
}
const desc = (id: string) => DD_ITEM[id]!.description;
const stats = (p: Partial<StatBlock>): StatBlock => ({ ...emptyStats(), ...p });
const combat = (p: Partial<StatBlock>, as = 1): CombatStats => ({ total: stats(p), attackSpeed: as });
const on = (id: string) => ({ sliders: {}, enabled: { [id]: true } });
const off = (id: string) => ({ sliders: {}, enabled: { [id]: false } });
const ex = (p: Partial<fx.ExtraStats>) => p;

describe('parsers (real Data Dragon text, patch 16.23.1)', () => {
  it('Plating, Resilience, Carve, Unmake, Winter\'s Caress, Rod of Ages level-up', () => {
    expect(fx.parsePlating(desc('3047'))).toBeCloseTo(0.1, 9);
    expect(fx.parseResilience(desc('3143'))).toBeCloseTo(0.3, 9);
    expect(fx.parseCarve(desc('3071'))).toEqual({ perStack: 0.06, maxStacks: 5 });
    expect(fx.parseUnmake(desc('8020'))).toBeCloseTo(0.12, 9);
    expect(fx.parseWintersCaress(desc('3110'))).toBeCloseTo(0.2, 9);
    expect(fx.parseRodOfAgesLevelUp(desc('6657'))).toBe(true);
  });
  it('return null when the text does not match', () => {
    for (const p of [fx.parsePlating, fx.parseResilience, fx.parseCarve, fx.parseUnmake, fx.parseWintersCaress, fx.parseRodOfAgesLevelUp]) {
      expect(p('<mainText>Nothing useful here.</mainText>')).toBeNull();
    }
    // Warden's Mail text has no number
    expect(fx.parsePlating(desc('3082'))).toBeNull();
  });
});

describe('permanent defender extras', () => {
  it('Plated Steelcaps and Randuin\'s parse their numbers', () => {
    const r = calculateBuild(testChampion, 1, [real('3047', { armor: 25 }), real('3143', { armor: 75 })]);
    expect(r.extras.attackDamageReduction).toBeCloseTo(0.1, 9);
    expect(r.extras.critDamageReduction).toBeCloseTo(0.3, 9);
    expect(r.itemEffects.find((l) => l.id === '3047:plating')?.source).toBe('datadragon');
  });
  it('Warden\'s Mail uses the wiki constants (15 flat, 20 % cap)', () => {
    const r = calculateBuild(testChampion, 1, [real('3082', { armor: 40 })]);
    expect(r.extras.attackFlatReduction).toBe(15);
    expect(r.extras.attackFlatReductionCap).toBeCloseTo(0.2, 9);
    expect(r.itemEffects.find((l) => l.id === '3082:rockSolid')?.source).toBe('wiki');
  });
  it('falls back to the wiki value when the text has no number', () => {
    const r = calculateBuild(testChampion, 1, [real('3047', { armor: 25 }, 'Plating.')]);
    expect(r.extras.attackDamageReduction).toBeCloseTo(0.1, 9);
    expect(r.itemEffects.find((l) => l.id === '3047:plating')?.source).toBe('wiki');
  });
  it('no defender items: all zero', () => {
    const r = calculateBuild(testChampion, 1, []);
    expect(r.extras.attackDamageReduction).toBe(0);
    expect(r.extras.attackFlatReduction).toBe(0);
    expect(r.extras.targetArmorReduction).toBe(0);
  });
});

describe('situational debuffs', () => {
  it('Carve 5 x 6 % = 30 %, Unmake 12 %, Winter\'s Caress 20 % (default on, can be switched off)', () => {
    const r = calculateBuild(testChampion, 1, [real('3071', { attackDamage: 45 }), real('8020', { hp: 350 }), real('3110', { armor: 75 })]);
    expect(r.situationalExtras.targetArmorReduction).toBeCloseTo(0.3, 9);
    expect(r.situationalExtras.targetMagicDamageTaken).toBeCloseTo(0.12, 9);
    expect(r.situationalExtras.targetAttackSpeedSlow).toBeCloseTo(0.2, 9);
    // permanent extras do not contain them
    expect(r.extras.targetArmorReduction).toBe(0);
    const offR = calculateBuild(testChampion, 1, [real('3071', { attackDamage: 45 })], undefined, undefined, undefined, off('3071:carve'));
    expect(offR.situationalExtras.targetArmorReduction).toBe(0);
  });
});

describe('heals', () => {
  it('Protoplasm Harness: 100 - 400 by level + 175 % bonus armor and magic resist, lowHealth', () => {
    const r = calculateBuild(testChampion, 1, [real('2525', { hp: 600, armor: 20 })]);
    expect(r.heals).toHaveLength(1);
    expect(r.heals[0]!.raw).toBeCloseTo(100 + 1.75 * 20, 9);
    expect(r.heals[0]!.final).toBeCloseTo(135, 9);
    expect(r.heals[0]!.lowHealth).toBe(true);
    const r18 = calculateBuild(testChampion, 18, [real('2525', { hp: 600, magicResist: 10 })]);
    expect(r18.heals[0]!.raw).toBeCloseTo(400 + 17.5, 9);
  });
  it('is scaled by heal and shield power, Spirit Visage and Revitalize like a shield', () => {
    const items = [real('2525', { hp: 600, armor: 20 }), real('3065', { hp: 400, healShieldPower: 0.1 })];
    const r = calculateBuild(testChampion, 1, items);
    expect(r.heals[0]!.final).toBeCloseTo(135 * 1.1 * 1.25, 9);
    expect(fx.shieldFinal(135, 0, { ...fx.emptyExtras(), lowHealthHealShieldAmp: 0.1 }, true, true)).toBeCloseTo(148.5, 9);
  });
  it('Death\'s Dance Defy is off by default, 75 % bonus AD when on', () => {
    const items = [real('6333', { attackDamage: 60, armor: 50, healShieldPower: 0.1 })];
    expect(calculateBuild(testChampion, 1, items).heals).toHaveLength(0);
    const r = calculateBuild(testChampion, 1, items, undefined, undefined, undefined, on('6333:defy'));
    expect(r.heals).toHaveLength(1);
    expect(r.heals[0]!.raw).toBeCloseTo(45, 9);
    expect(r.heals[0]!.final).toBeCloseTo(49.5, 9);
    expect(r.heals[0]!.lowHealth).toBe(false);
  });
  it('EHP with shields and heals adds the heal to the health pool; the old metrics are unchanged', () => {
    const r = calculateBuild(testChampion, 1, [real('2525', { hp: 600, armor: 20 })]);
    // situational: hp 600 + 600 + 100 (Lifeline health), armor 30 + 20, heal 135
    expect(r.situationalDerived.ehpPhysicalWithShieldsAndHeals).toBeCloseTo((1300 + 135) * 1.5, 6);
    expect(r.situationalDerived.ehpMagicWithShieldsAndHeals).toBeCloseTo((1300 + 135) * 1.32, 6);
    expect(r.situationalDerived.ehpPhysicalWithShields).toBeCloseTo(1300 * 1.5, 6);
    const none = calculateBuild(testChampion, 1, [real('3065', { hp: 400 })]);
    expect(none.heals).toEqual([]);
    expect(none.situationalDerived.ehpPhysicalWithShieldsAndHeals).toBeCloseTo(none.situationalDerived.ehpPhysicalWithShields, 9);
  });
});

describe('Rod of Ages level-up', () => {
  const rod = (description?: string) => real('6657', { abilityPower: 45, hp: 350, mana: 500 }, description);
  const max = { sliders: { rodOfAges: 10 }, enabled: {} };
  it('max stacks gives +1 effective level for base stats and level-dependent effects', () => {
    const r = calculateBuild(testChampion, 11, [rod(), real('2525', { hp: 600 })], undefined, undefined, undefined, max);
    expect(r.levelBonus).toBe(1);
    expect(r.level).toBe(12);
    expect(r.base.hp).toBeCloseTo(championStatsAtLevel(testChampion, 12).hp, 9);
    expect(r.heals[0]!.raw).toBeCloseTo(100 + (300 * 11) / 17, 9);
  });
  it('9 stacks or no slider: no level', () => {
    expect(calculateBuild(testChampion, 11, [rod()], undefined, undefined, undefined, { sliders: { rodOfAges: 9 }, enabled: {} }).levelBonus).toBe(0);
    expect(calculateBuild(testChampion, 11, [rod()]).level).toBe(11);
  });
  it('level 18 stays 18 (cap), Top with the quest reaches 19 and is capped at 20', () => {
    expect(calculateBuild(testChampion, 18, [rod()], undefined, undefined, undefined, max)).toMatchObject({ level: 18, levelBonus: 0 });
    const top = { role: 'top' as const, midBonusPercent: null, inJungle: false };
    expect(calculateBuild(testChampion, 18, [rod()], undefined, undefined, top, max)).toMatchObject({ level: 19, levelBonus: 1 });
    expect(calculateBuild(testChampion, 20, [rod()], undefined, undefined, top, max)).toMatchObject({ level: 20, levelBonus: 0 });
    const noQuest = { ...top, questCompleted: false };
    expect(calculateBuild(testChampion, 18, [rod()], undefined, undefined, noQuest, max)).toMatchObject({ level: 18, levelBonus: 0 });
  });
  it('does nothing when the text no longer says "gain a level"', () => {
    const r = calculateBuild(testChampion, 11, [rod(desc('6657').replace('Upon reaching max stacks, gain a level.', ''))], undefined, undefined, undefined, max);
    expect(r.levelBonus).toBe(0);
    expect(r.level).toBe(11);
  });
});

describe('Spirit Visage health regen', () => {
  it('own +100 % base regen: total base regen x 2.5 (+150 %)', () => {
    const r = calculateBuild(testChampion, 1, [real('3065', { hp: 400, baseHpRegenPercent: 1 })]);
    expect(r.total.hpRegen).toBeCloseTo(5 * 2.5, 9);
  });
  it('multiplies the total regen including flat regen', () => {
    const r = calculateBuild(testChampion, 1, [real('3065', { hp: 400, baseHpRegenPercent: 1 }), makeItem('Regen', 500, { hpRegen: 10 })]);
    expect(r.total.hpRegen).toBeCloseTo((5 * 2 + 10) * 1.25, 9);
  });
  it('without Spirit Visage the regen is unchanged', () => {
    expect(calculateBuild(testChampion, 1, [makeItem('Regen', 500, { hpRegen: 10 })]).total.hpRegen).toBeCloseTo(15, 9);
  });
});

describe('autoAttackAgainst with defender reductions', () => {
  it('without extras (undefined or all zero) the result equals the plain formula', () => {
    const c = combat({ attackDamage: 100, critChance: 0.5, critDamage: 1.75, lethality: 20 }, 2);
    const plain = autoAttackAgainst(c, stats({ armor: 120, hp: 1000 }));
    expect(autoAttackAgainst(c, stats({ armor: 120, hp: 1000 }), fx.emptyExtras(), fx.emptyExtras())).toEqual(plain);
    expect(plain.perHitAfterArmor).toBeCloseTo(137.5 * 0.5, 9);
  });
  it('Plating: -10 % after armor', () => {
    const a = autoAttackAgainst(combat({ attackDamage: 100 }), stats({ armor: 100 }), undefined, ex({ attackDamageReduction: 0.1 }));
    expect(a.perHitAfterArmor).toBeCloseTo(45, 9);
    expect(a.perHit).toBe(100);
  });
  it('Resilience reduces only the critical hit, averaged by crit chance', () => {
    const c = combat({ attackDamage: 100, critChance: 0.5, critDamage: 2 });
    const a = autoAttackAgainst(c, stats({ armor: 0 }), undefined, ex({ critDamageReduction: 0.3 }));
    expect(a.perHitAfterArmor).toBeCloseTo(0.5 * 100 + 0.5 * 140, 9);
    const both = autoAttackAgainst(c, stats({ armor: 0 }), undefined, ex({ critDamageReduction: 0.3, attackDamageReduction: 0.1 }));
    expect(both.perHitAfterArmor).toBeCloseTo(120 * 0.9, 9);
    // crit chance above 100 % is capped: every hit is a crit
    const capped = autoAttackAgainst(combat({ attackDamage: 100, critChance: 1.6, critDamage: 2 }), stats({ armor: 0 }), undefined, ex({ critDamageReduction: 0.3 }));
    expect(capped.perHitAfterArmor).toBeCloseTo(140, 9);
  });
  it('Rock Solid: flat reduction, capped at 20 % of the attack, after armor and before Plating', () => {
    const flat = ex({ attackFlatReduction: 15, attackFlatReductionCap: 0.2 });
    expect(autoAttackAgainst(combat({ attackDamage: 100 }), stats({ armor: 0 }), undefined, flat).perHitAfterArmor).toBeCloseTo(85, 9);
    expect(autoAttackAgainst(combat({ attackDamage: 50 }), stats({ armor: 0 }), undefined, flat).perHitAfterArmor).toBeCloseTo(40, 9); // cap 10
    // armor first (100 -> 50), then min(15, 10), then Plating
    expect(autoAttackAgainst(combat({ attackDamage: 100 }), stats({ armor: 100 }), undefined, { ...flat, attackDamageReduction: 0.1 }).perHitAfterArmor).toBeCloseTo((50 - 10) * 0.9, 9);
  });
  it('crit hit: Resilience on the crit instance, then Rock Solid on the post-armor crit damage', () => {
    const c = combat({ attackDamage: 100, critChance: 0.5, critDamage: 2 });
    const a = autoAttackAgainst(c, stats({ armor: 0 }), undefined, ex({ critDamageReduction: 0.3, attackFlatReduction: 15, attackFlatReductionCap: 0.2 }));
    expect(a.perHitAfterArmor).toBeCloseTo(0.5 * 85 + 0.5 * 125, 9);
  });
  it('Carve: armor x 0.7 before percent penetration and lethality', () => {
    const c = combat({ attackDamage: 100, armorPenPercent: 0.3, lethality: 20 });
    const a = autoAttackAgainst(c, stats({ armor: 100, hp: 1000 }), ex({ targetArmorReduction: 0.3 }));
    // 100 -> 70 -> 49 -> 29
    expect(a.perHitAfterArmor).toBeCloseTo((100 * 100) / 129, 9);
    expect(a.fractionOfHp).toBeCloseTo(a.perHitAfterArmor / 1000, 12);
  });
  it('Carve does not change armor <= 0', () => {
    const e = ex({ targetArmorReduction: 0.3 });
    expect(autoAttackAgainst(combat({ attackDamage: 100 }), stats({ armor: -50 }), e).perHitAfterArmor).toBeCloseTo(100 * (2 - 100 / 150), 9);
    expect(autoAttackAgainst(combat({ attackDamage: 100 }), stats({ armor: 0 }), e).perHitAfterArmor).toBeCloseTo(100, 9);
  });
  it('Frozen Heart slows the attack speed of the attacker (dps after armor only)', () => {
    const a = autoAttackAgainst(combat({ attackDamage: 100 }, 2), stats({ armor: 0 }), undefined, ex({ targetAttackSpeedSlow: 0.2 }));
    expect(a.dps).toBeCloseTo(200, 9);
    expect(a.dpsAfterArmor).toBeCloseTo(160, 9);
    const capped = autoAttackAgainst(combat({ attackDamage: 100 }, 2.5), stats({ armor: 0 }), undefined, ex({ targetAttackSpeedSlow: 0.2 }));
    expect(capped.dpsAfterArmor).toBeCloseTo(200, 9);
  });
});

describe('Unmake and Carve against EHP and abilities', () => {
  it('Unmake: magic EHP / 1.12, physical unchanged, with shields too', () => {
    const e = ehpAgainst(stats({ hp: 1000, armor: 100, magicResist: 100 }), emptyStats(), [], ex({ targetMagicDamageTaken: 0.12 }));
    expect(e.magic).toBeCloseTo(2000 / 1.12, 9);
    expect(e.physical).toBeCloseTo(2000, 9);
    expect(e.magicMultiplier).toBeCloseTo(0.5 * 1.12, 9);
  });
  it('Carve: physical EHP against the attacker uses the reduced armor, before penetration', () => {
    const e = ehpAgainst(stats({ hp: 1000, armor: 100 }), stats({ lethality: 20 }), [], ex({ targetArmorReduction: 0.3 }));
    expect(e.effectiveArmor).toBeCloseTo(50, 9);
    expect(e.physical).toBeCloseTo(1500, 9);
  });
  it('without attacker extras ehpAgainst is unchanged', () => {
    const d = stats({ hp: 1000, armor: 100, magicResist: 50 });
    expect(ehpAgainst(d, emptyStats(), [], fx.emptyExtras())).toEqual(ehpAgainst(d, emptyStats()));
  });
  it('Unmake raises magic ability damage after resist by 12 %', () => {
    const annie = buildChampionAbilities({ championId: 'Annie', version: '1', patchFolder: '16.23', dd: annieFixture.dd, cd: annieFixture.cd });
    const result = calculateBuild(testChampion, 9, []);
    const defender = stats({ hp: 2000, magicResist: 100, armor: 50 });
    const side = (extras?: fx.ExtraStats) => ({ ...makeSide(result, combat({ abilityPower: 100 }), annie.abilities, { Q: 3 }, 1), extras });
    const base = abilityDamageRows(side(), defender).find((r) => r.slot === 'Q')!;
    const um = abilityDamageRows(side({ ...fx.emptyExtras(), targetMagicDamageTaken: 0.12 }), defender).find((r) => r.slot === 'Q')!;
    expect(base.perCastAfterResist).toBeCloseTo(125, 6);
    expect(um.perCastAfterResist).toBeCloseTo(140, 6);
    expect(um.perCast).toBeCloseTo(base.perCast, 9);
  });
});

describe('matchup with real item extras', () => {
  it('attacker Black Cleaver carves, defender Plated Steelcaps and Frozen Heart reduce', () => {
    const atkResult = calculateBuild(testChampion, 1, [real('3071', { attackDamage: 45 })]);
    const defResult = calculateBuild(testChampion, 1, [real('3047', { armor: 25 }), real('3110', { armor: 75 })]);
    const atk = makeSide(atkResult, { ...combatStats(atkResult, emptyStats()), attackSpeed: 2 }, null, {}, 1);
    const def = makeSide(defResult, combatStats(defResult, emptyStats()), null, {}, 1);
    const m = matchup(atk, def);
    const ad = atkResult.situationalTotal.attackDamage; // 60 + 45
    const defArmor = defResult.situationalTotal.armor; // 30 + 25 + 75
    // attacker has no penetration: armor x 0.7, defender's Plating -10 %
    expect(m.aToB.autoAttack.perHitAfterArmor).toBeCloseTo((ad * 100) / (100 + defArmor * 0.7) * 0.9, 9);
    // Winter's Caress: 2 attacks per second x 0.8
    expect(m.aToB.autoAttack.dpsAfterArmor).toBeCloseTo(m.aToB.autoAttack.perHitAfterArmor * 1.6, 9);
    // defender EHP against the attacker uses the carved armor
    expect(m.aToB.defenderEhp.effectiveArmor).toBeCloseTo(defArmor * 0.7, 9);
    // the other direction is unaffected by the attacker's debuffs: no Carve for the defender
    expect(m.bToA.defenderEhp.effectiveArmor).toBeCloseTo(atkResult.situationalTotal.armor, 9);
  });
});
