import { describe, expect, it } from 'vitest';
import type { Item, StatBlock } from '../types';
import { calculateBuild, onHitMetrics } from './build';
import { damageMultiplier } from './derived';
import { makeItem, testChampion } from './fixtures';
import { emptyItemEffectInputs, parseOnHitBonus } from './itemEffects';
import { DD_ITEM } from './itemEffects.fixtures';
import { autoAttackAgainst, makeSide, matchup, type CombatStats } from './matchup';
import { onHitAfterResist, onHitLines, phantomHitActive, spellbladeProc, type OnHitAttacker } from './onHit';
import { emptyStats } from './stats';

function real(id: string, stats: Partial<StatBlock> = {}, description?: string): Item {
  const dd = DD_ITEM[id];
  return makeItem(dd.name, 1000, stats, { id, name: dd.name, description: description ?? dd.description });
}
const atk: OnHitAttacker = { baseAd: 100, bonusAd: 50, ap: 200, maxHp: 3000, maxMana: 1000, critChance: 0.5 };
const target = { maxHp: 2000, currentHpPercent: 1 };
const one = (id: string, melee = true, t: typeof target | undefined = target, level = 11, a = atk) => onHitLines([real(id)], a, melee, level, false, t).lines[0];

describe('parseOnHitBonus', () => {
  it('reads amount and damage type from the Data Dragon text', () => {
    expect(parseOnHitBonus(DD_ITEM['1043'].description)).toEqual({ amount: 15, type: 'physical' });
    expect(parseOnHitBonus(DD_ITEM['3124'].description)).toEqual({ amount: 30, type: 'magic' });
  });
  it('does not match when the text changed or the bonus is minion-only', () => {
    expect(parseOnHitBonus('<mainText>Something else</mainText>')).toBeNull();
    expect(parseOnHitBonus(DD_ITEM['1054'].description)).toBeNull();
  });
  it('lines: parsed for Recurve and Guinsoo, none on no match', () => {
    expect(one('1043')).toMatchObject({ name: 'Sting', damageType: 'physical', perHit: 15, avgPerHit: 15 });
    expect(one('3124')).toMatchObject({ name: 'Wrath', damageType: 'magic', perHit: 30 });
    const broken = onHitLines([real('1043', {}, 'nothing'), real('3124', {}, 'nothing')], atk, true, 11, false, target);
    expect(broken.lines).toEqual([]);
    expect(broken.total).toBe(0);
  });
});

describe('onHitLines', () => {
  it('wiki items', () => {
    expect(one('3091')).toMatchObject({ damageType: 'magic', perHit: 45 });
    expect(one('3115').perHit).toBeCloseTo(15 + 0.15 * 200);
    expect(one('3302').perHit).toBeCloseTo(30 + 0.1 * 50 + 0.1 * 200);
    expect(one('3042').perHit).toBeCloseTo(0.012 * 1000);
    expect(one('3042').damageType).toBe('physical');
  });
  it('Terminus uses bonus AD only (never negative)', () => {
    expect(one('3302', true, target, 11, { ...atk, bonusAd: -10 }).perHit).toBeCloseTo(30 + 20);
  });
  it('BotRK: current health of the target, melee / ranged', () => {
    expect(one('3153').perHit).toBeCloseTo(0.09 * 2000);
    expect(one('3153', false).perHit).toBeCloseTo(0.06 * 2000);
    expect(one('3153', true, { maxHp: 2000, currentHpPercent: 0.5 }).perHit).toBeCloseTo(90);
    expect(onHitLines([real('3153')], atk, true, 11, false).lines).toEqual([]);
  });
  it('Titanic Hydra: own max health, melee / ranged', () => {
    expect(one('3748').perHit).toBeCloseTo(30);
    expect(one('3748', false).perHit).toBeCloseTo(15);
  });
  it('Kraken Slayer: level curve, melee / ranged, missing health, average proc / 3', () => {
    expect(one('6672', true, target, 1).perHit).toBeCloseTo(150);
    expect(one('6672', true, target, 8).perHit).toBeCloseTo(150);
    expect(one('6672', true, target, 9).perHit).toBeCloseTo(155);
    expect(one('6672', true, target, 18).perHit).toBeCloseTo(200);
    expect(one('6672', true, target, 20).perHit).toBeCloseTo(210);
    expect(one('6672', false, target, 1).perHit).toBeCloseTo(120);
    expect(one('6672', false, target, 9).perHit).toBeCloseTo(124);
    expect(one('6672', false, target, 18).perHit).toBeCloseTo(160);
    const half = one('6672', true, { maxHp: 2000, currentHpPercent: 0.5 }, 1);
    expect(half.perHit).toBeCloseTo(150 * 1.375);
    expect(half.avgPerHit).toBeCloseTo((150 * 1.375) / 3);
    expect(one('6672', true, { maxHp: 2000, currentHpPercent: 0 }, 1).perHit).toBeCloseTo(150 * 1.75);
    expect(one('6672', true, undefined, 1).perHit).toBeCloseTo(150);
  });
  it('Phantom Hit multiplies by 4/3 except Kraken Slayer', () => {
    const items = [real('3124'), real('1043'), real('6672')];
    const r = onHitLines(items, atk, true, 1, true, target);
    expect(r.lines.find((l) => l.itemId === '3124')!.avgPerHit).toBeCloseTo(40);
    expect(r.lines.find((l) => l.itemId === '1043')!.avgPerHit).toBeCloseTo(20);
    expect(r.lines.find((l) => l.itemId === '6672')!.avgPerHit).toBeCloseTo(50);
    expect(r.physical).toBeCloseTo(70);
    expect(r.magic).toBeCloseTo(40);
    expect(r.total).toBeCloseTo(110);
    // Phantom Hit needs Guinsoo's in the build.
    expect(onHitLines([real('1043')], atk, true, 1, true, target).lines[0].avgPerHit).toBe(15);
  });
  it('phantomHitActive follows the Seething Strike toggle (default on)', () => {
    const g = [real('3124')];
    expect(phantomHitActive(g, emptyItemEffectInputs())).toBe(true);
    expect(phantomHitActive(g, { sliders: {}, enabled: { '3124:seething': false } })).toBe(false);
    expect(phantomHitActive([real('1043')], emptyItemEffectInputs())).toBe(false);
  });
  it('counts the same item once', () => {
    const r = onHitLines([real('1043'), real('1043'), real('3091')], atk, true, 1, false, target);
    expect(r.lines).toHaveLength(2);
    expect(r.physical).toBe(15);
    expect(r.magic).toBe(45);
  });
  it('is not crit-multiplied', () => {
    expect(one('1043', true, target, 11, { ...atk, critChance: 1 }).perHit).toBe(15);
  });
});

describe('spellbladeProc', () => {
  const proc = (id: string, a = atk) => spellbladeProc([real(id)], a)!;
  it('each item', () => {
    expect(proc('3057')).toMatchObject({ perProc: 100, damageType: 'physical', cooldown: 1.5 });
    expect(proc('3078').perProc).toBeCloseTo(200);
    expect(proc('6662').perProc).toBeCloseTo(150);
    expect(proc('3877').perProc).toBeCloseTo(100);
    expect(proc('3100')).toMatchObject({ damageType: 'magic' });
    expect(proc('3100').perProc).toBeCloseTo(75 + 0.45 * 200);
    expect(proc('2510').perProc).toBeCloseTo(75 + 0.1 * 200);
  });
  it('Essence Reaver: 125 % base AD + 50 x crit chance', () => {
    expect(proc('3508').perProc).toBeCloseTo(125 + 25);
    expect(proc('3508', { ...atk, critChance: 2 }).perProc).toBeCloseTo(175);
    expect(proc('3508', { ...atk, critChance: 0 }).perProc).toBeCloseTo(125);
  });
  it('highest raw damage wins; none without a Spellblade item', () => {
    expect(spellbladeProc([real('3057'), real('3078')], atk)!.itemId).toBe('3078');
    expect(spellbladeProc([real('1043')], atk)).toBeNull();
  });
});

describe('resist application', () => {
  const mk = (p: Partial<StatBlock>, as = 1): CombatStats => ({ total: { ...emptyStats(), ...p }, attackSpeed: as });
  const lines = { physical: 20, magic: 30 };
  it('physical x armor multiplier, magic x MR multiplier', () => {
    const d = { ...emptyStats(), hp: 1000, armor: 100, magicResist: 50 };
    const r = autoAttackAgainst(mk({ attackDamage: 100 }, 2), d, undefined, undefined, lines);
    expect(r.onHitPerHit).toBe(50);
    expect(r.onHitAfterResist).toBeCloseTo(20 * 0.5 + 30 * (100 / 150));
    expect(r.perHitAfterArmor).toBeCloseTo(50);
    expect(r.perHitWithOnHit).toBeCloseTo(50 + r.onHitAfterResist);
    expect(r.dpsWithOnHit).toBeCloseTo(r.perHitWithOnHit * 2);
    expect(r.fractionOfHpWithOnHit).toBeCloseTo(r.perHitWithOnHit / 1000);
  });
  it('penetration, Carve and Unmake apply; reductions do not', () => {
    const d = { ...emptyStats(), hp: 1000, armor: 100, magicResist: 100 };
    const a = mk({ attackDamage: 100, armorPenPercent: 0.3, lethality: 10, magicPenPercent: 0.5, magicPenFlat: 10 });
    const r = autoAttackAgainst(a, d, { targetArmorReduction: 0.3, targetMagicDamageTaken: 0.12 }, { attackDamageReduction: 0.1, attackFlatReduction: 15, attackFlatReductionCap: 0.2, critDamageReduction: 0.3 }, lines);
    const armor = 100 * 0.7 * 0.7 - 10;
    expect(r.onHitAfterResist).toBeCloseTo(20 * damageMultiplier(armor) + 30 * damageMultiplier(100 * 0.5 - 10) * 1.12);
    // The attack itself is reduced, the on-hit part is not.
    expect(r.perHitAfterArmor).toBeLessThan(100 * damageMultiplier(armor));
  });
  it('Frozen Heart slows the attacks per second of the on-hit DPS too', () => {
    const d = { ...emptyStats(), hp: 1000 };
    const r = autoAttackAgainst(mk({ attackDamage: 100 }, 2), d, undefined, { targetAttackSpeedSlow: 0.2 }, lines);
    expect(r.dpsWithOnHit).toBeCloseTo(r.perHitWithOnHit * 1.6);
  });
  it('without on-hit the totals equal the old attack-only values', () => {
    const r = autoAttackAgainst(mk({ attackDamage: 100 }), { ...emptyStats(), hp: 1000, armor: 100 });
    expect(r.perHitWithOnHit).toBe(r.perHitAfterArmor);
    expect(r.dpsWithOnHit).toBe(r.dpsAfterArmor);
    expect(r.onHitPerHit).toBe(0);
  });
  it('onHitAfterResist helper', () => {
    expect(onHitAfterResist({ physical: 10, magic: 10 }, 0.5, 0.25)).toBeCloseTo(7.5);
  });
});

describe('matchup direction', () => {
  it('uses the defender max health at 100 % for BotRK and adds a Spellblade row', () => {
    const items = [real('3153'), real('3078')];
    const result = calculateBuild(testChampion, 1, items);
    const defender = calculateBuild(testChampion, 1, []);
    const aCombat: CombatStats = { total: { ...result.situationalTotal }, attackSpeed: result.attackSpeed };
    const dCombat: CombatStats = { total: { ...defender.situationalTotal, armor: 100 }, attackSpeed: 1 };
    const a = makeSide(result, aCombat, null, {}, 1, { items, melee: true, phantomHit: false });
    const b = makeSide(defender, dCombat, null, {}, 1);
    const m = matchup(a, b);
    const hp = dCombat.total.hp;
    expect(m.aToB.onHitLines).toHaveLength(1);
    expect(m.aToB.onHitLines[0].perHit).toBeCloseTo(0.09 * hp);
    expect(m.aToB.autoAttack.onHitAfterResist).toBeCloseTo(0.09 * hp * 0.5);
    expect(m.aToB.spellblade!.perProc).toBeCloseTo(2 * result.base.attackDamage);
    expect(m.aToB.spellblade!.perProcAfterResist).toBeCloseTo(m.aToB.spellblade!.perProc * 0.5);
    // The defender has no on-hit input.
    expect(m.bToA.onHitLines).toEqual([]);
    expect(m.bToA.spellblade).toBeNull();
  });
});

describe('build result', () => {
  it('on-hit metrics without a target', () => {
    const items = [real('3124', { attackDamage: 30 }), real('3078', { attackDamage: 36 })];
    const r = calculateBuild(testChampion, 1, items);
    const ad = r.total.attackDamage;
    expect(r.onHit.lines).toHaveLength(1);
    expect(r.onHit.onHitPerHit).toBeCloseTo(30 * (4 / 3));
    expect(r.onHit.attackPerHit).toBeCloseTo(ad);
    expect(r.onHit.autoAttackDpsWithOnHit).toBeCloseTo((ad + 40) * r.attackSpeed);
    expect(r.onHit.spellblade!.perProc).toBeCloseTo(2 * r.base.attackDamage);
    expect(r.onHit.vsTarget).toBeNull();
    expect(r.derived.autoAttackDps).toBeCloseTo(ad * r.attackSpeed);
  });
  it('vs target uses the build penetration', () => {
    const items = [real('3042', { attackDamage: 35, mana: 1000, armorPenPercent: 0.4, lethality: 10 }), real('3100', { abilityPower: 90 })];
    const r = calculateBuild(testChampion, 1, items, undefined, undefined, undefined, undefined, undefined, { armor: 100, magicResist: 50, maxHp: 2000, currentHpPercent: 1 });
    const v = r.onHit.vsTarget!;
    const pm = damageMultiplier(100 * 0.6 - 10);
    expect(v.physicalMultiplier).toBeCloseTo(pm);
    expect(v.magicMultiplier).toBeCloseTo(100 / 150);
    expect(v.onHitPerHit).toBeCloseTo(0.012 * r.total.mana * pm);
    expect(v.attackPerHit).toBeCloseTo(r.onHit.attackPerHit * pm);
    expect(v.dps).toBeCloseTo((v.attackPerHit + v.onHitPerHit) * r.attackSpeed);
    expect(v.spellbladePerProc).toBeCloseTo(r.onHit.spellblade!.perProc * (100 / 150));
  });
  it('onHitMetrics: magic penetration on magic on-hit, empty build', () => {
    const total = { ...emptyStats(), attackDamage: 100, abilityPower: 100, magicPenPercent: 0.5 };
    const m = onHitMetrics([real('3091')], total, emptyStats(), 1, 1, true, emptyItemEffectInputs(), { armor: 0, magicResist: 100, maxHp: 1000, currentHpPercent: 1 });
    expect(m.vsTarget!.onHitPerHit).toBeCloseTo(45 * (100 / 150));
    const e = onHitMetrics([], total, emptyStats(), 1, 1, true, emptyItemEffectInputs());
    expect(e.lines).toEqual([]);
    expect(e.spellblade).toBeNull();
  });
});
