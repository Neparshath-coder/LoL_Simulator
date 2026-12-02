import { describe, expect, it } from 'vitest';
import type { Rune, RuneTree } from '../types';
import { calculateBuild } from './build';
import { makeItem, testChampion } from './fixtures';
import { moveSpeedBeforeCaps } from './moveSpeed';
import {
  parseAbsoluteFocus, parseBiscuitDelivery, parseCelerity, parseConditioning, parseJackOfAllTrades, parseManaflowBand,
  parseOvergrowth, parseTranscendence, parseUnflinching, parseWaterwalking, permanentRuneStats,
} from './runeEffects';
import { emptyRunePage } from './runes';
import { conditionInputsNeeded, emptyStackInputs, sanitizeStackInputs, stackStats, stackableRunes, type StackInputs } from './stacks';
import { emptyStats } from './stats';

// Raw Data Dragon longDesc strings, patch 16.23.
const TRANSCENDENCE = "Gain bonuses upon reaching the following levels:<br>Level 5: +5 <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_CDR'>Ability Haste</lol-uikit-tooltipped-keyword> <br>Level 8: +5 <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_CDR'>Ability Haste</lol-uikit-tooltipped-keyword> <br>Level 11: On Champion takedown, reduce the remaining cooldown of basic abilities by 20%.";
const CELERITY = 'All movement bonuses are 7% more effective on you and gain <speed>1% Move Speed</speed>.';
const JACK = "For each different stat gained from items, gain one Jack stack. Each stack grants you <speed>1 Ability Haste</speed>.<br><br>Gain 8 or 20 bonus <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Adaptive'>Adaptive Force</lol-uikit-tooltipped-keyword> at 5 and 10 stacks, respectively.";
const FOCUS = "While above 70% health, gain an <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Adaptive'><font color='#48C4B7'>adaptive</font></lol-uikit-tooltipped-keyword> bonus of up to 18 Attack Damage or 30 Ability Power (based on level). <br><br>Grants 1.8 Attack Damage or 3 Ability Power at level 1. ";
const CONDITIONING = 'After 12 min gain +8 Armor and +8 Magic Resist and increase your Armor and Magic Resist by 3%.';
const WATER = "Gain <speed>10 Move Speed</speed> and <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Adaptive'><font color='#48C4B7'>13 - 30 Adaptive Force</font></lol-uikit-tooltipped-keyword> (based on level) when in the river.<br><br><i>May you be as swift.</i>";
const UNFLINCHING = 'Gain 10 Armor and Magic Resist when crowd controlled and for 2 seconds after.';
const OVERGROWTH = "Absorb life essence from monsters or enemy minions that die near you, permanently gaining 3 maximum health for every 8.<br><br>When you've absorbed 120 monsters or enemy minions, gain an additional 3.5% maximum health.";
const MANAFLOW = 'Hitting an enemy champion with an ability permanently increases your maximum mana by 25, up to 250 mana.<br><br>After reaching 250 bonus mana, restore 1% of your missing mana every 5 seconds.<br><br>Cooldown: 15 seconds';
const BISCUIT = 'Biscuit Delivery: Gain a Total Biscuit of Everlasting Will every 2 mins, until 6 min.<br><br>Biscuits restore 20 + 2% of your maximum health, increased by up to 100% based on missing Health. Consuming or selling a Biscuit permanently increases your max health by 30. ';

describe('parsers', () => {
  it('read the real strings', () => {
    expect(parseTranscendence(TRANSCENDENCE)).toEqual([{ level: 5, abilityHaste: 5 }, { level: 8, abilityHaste: 5 }]);
    expect(parseCelerity(CELERITY)).toEqual({ moreEffective: 0.07, moveSpeedPercent: 0.01 });
    expect(parseJackOfAllTrades(JACK)).toEqual({ hastePerStack: 1, adaptiveLow: 8, adaptiveHigh: 20, lowAt: 5, highAt: 10 });
    expect(parseAbsoluteFocus(FOCUS)).toEqual({ adMax: 18, apMax: 30, adLevel1: 1.8, apLevel1: 3, healthThresholdPercent: 70 });
    expect(parseConditioning(CONDITIONING)).toEqual({ minutes: 12, armor: 8, magicResist: 8, percent: 0.03 });
    expect(parseWaterwalking(WATER)).toEqual({ moveSpeed: 10, apMin: 13, apMax: 30 });
    expect(parseUnflinching(UNFLINCHING)).toEqual({ resist: 10 });
    expect(parseOvergrowth(OVERGROWTH)).toEqual({ healthPerStep: 3, step: 8, threshold: 120, healthPercent: 0.035 });
    expect(parseManaflowBand(MANAFLOW)).toEqual({ manaPerStack: 25, maxMana: 250, maxStacks: 10 });
    expect(parseBiscuitDelivery(BISCUIT)).toEqual({ intervalMinutes: 2, untilMinutes: 6, health: 30 });
  });
  it('return null on text that does not match', () => {
    for (const f of [parseTranscendence, parseCelerity, parseJackOfAllTrades, parseAbsoluteFocus, parseConditioning, parseWaterwalking,
      parseUnflinching, parseOvergrowth, parseManaflowBand, parseBiscuitDelivery]) {
      expect(f('Something completely different.')).toBeNull();
    }
    expect(parseCelerity('All movement bonuses are 7% more effective on you.')).toBeNull();
    expect(parseOvergrowth('permanently gaining 3 maximum health for every 0. absorbed 5 monsters or enemy minions, gain an additional 1% maximum health')).toBeNull();
  });
});

const rune = (id: number, key: string, longDesc: string): Rune => ({ id, key, name: key, icon: '', shortDesc: '', longDesc });
const R = {
  trans: rune(1, 'Transcendence', TRANSCENDENCE), cel: rune(2, 'Celerity', CELERITY), jack: rune(3, 'JackOfAllTrades', JACK),
  focus: rune(4, 'AbsoluteFocus', FOCUS), cond: rune(5, 'Conditioning', CONDITIONING), water: rune(6, 'Waterwalking', WATER),
  unf: rune(7, 'Unflinching', UNFLINCHING), over: rune(8, 'Overgrowth', OVERGROWTH), mana: rune(9, 'ManaflowBand', MANAFLOW),
  bis: rune(10, 'BiscuitDelivery', BISCUIT), broken: rune(11, 'Celerity', 'unreadable'), brokenCond: rune(12, 'Conditioning', 'unreadable'),
};
const trees: RuneTree[] = [{ id: 1, key: 'T', name: 'T', icon: '', slots: [[R.trans, R.cel, R.jack, R.focus], [R.cond, R.water, R.unf, R.over], [R.mana, R.bis, R.broken, R.brokenCond]] }];
// Rune ids go into the secondary slots / keystone so any combination can be chosen (the engine only looks at the ids).
const pageOf = (...ids: number[]) => ({
  ...emptyRunePage(),
  primaryTreeId: 1,
  keystoneId: ids[0] ?? null,
  primaryRuneIds: [ids[1] ?? null, ids[2] ?? null, ids[3] ?? null] as (number | null)[],
  secondaryRuneIds: [ids[4] ?? null, ids[5] ?? null] as (number | null)[],
});
const inp = (o: Partial<StackInputs> = {}): StackInputs => ({ ...emptyStackInputs(), ...o });
const stack = (p: ReturnType<typeof pageOf>, i: StackInputs, level = 10, adaptive: 'ad' | 'ap' = 'ad') =>
  stackStats(testChampion, level, [], p, trees, i, adaptive);

describe('permanentRuneStats', () => {
  it('Transcendence gives haste per reached level', () => {
    const s = (lvl: number) => permanentRuneStats(pageOf(1), trees, lvl, emptyStats(), 'ad').stats.abilityHaste;
    expect([s(4), s(5), s(7), s(8), s(18)]).toEqual([0, 5, 5, 10, 10]);
  });
  it('Celerity gives 1% move speed and the effectiveness', () => {
    const r = permanentRuneStats(pageOf(2), trees, 1, emptyStats(), 'ad');
    expect(r.stats.moveSpeedPercent).toBeCloseTo(0.01);
    expect(r.moveSpeedBonusEffectiveness).toBeCloseTo(0.07);
    const bad = permanentRuneStats(pageOf(11), trees, 1, emptyStats(), 'ad');
    expect(bad.stats.moveSpeedPercent).toBe(0);
    expect(bad.moveSpeedBonusEffectiveness).toBe(0);
  });
  it('Jack of All Trades counts distinct item stats, thresholds are not cumulative', () => {
    const four = { ...emptyStats(), hp: 1, armor: 1, attackDamage: 1, moveSpeed: 1 };
    const r4 = permanentRuneStats(pageOf(3), trees, 1, four, 'ad');
    expect(r4.jackStacks).toBe(4);
    expect(r4.stats.abilityHaste).toBe(4);
    expect(r4.stats.attackDamage).toBe(0);
    const five = { ...four, mana: 1 };
    expect(permanentRuneStats(pageOf(3), trees, 1, five, 'ap').stats.abilityPower).toBe(8);
    expect(permanentRuneStats(pageOf(3), trees, 1, five, 'ad').stats.attackDamage).toBeCloseTo(4.8);
    const ten = { ...five, abilityPower: 1, magicResist: 1, hpRegen: 1, manaRegen: 1, lifeSteal: 1 };
    const r10 = permanentRuneStats(pageOf(3), trees, 1, ten, 'ap');
    expect(r10.jackStacks).toBe(10);
    expect(r10.stats.abilityPower).toBe(20);
    expect(r10.stats.abilityHaste).toBe(10);
  });
});

describe('moveSpeedBeforeCaps', () => {
  it('multiplies bonus flat and percent but not the base', () => {
    expect(moveSpeedBeforeCaps(340, 40, 0.1)).toBeCloseTo(380 * 1.1);
    expect(moveSpeedBeforeCaps(340, 40, 0.1, 0.07)).toBeCloseTo((340 + 40 * 1.07) * (1 + 0.1 * 1.07));
    expect(moveSpeedBeforeCaps(340, 0, 0, 0.07)).toBe(340);
  });
});

describe('conditional runes (stackStats)', () => {
  it('Absolute Focus scales by level, needs the threshold and caps at level 18', () => {
    const p = pageOf(4);
    expect(stack(p, inp(), 1, 'ap').stats.abilityPower).toBeCloseTo(3);
    expect(stack(p, inp(), 18, 'ap').stats.abilityPower).toBeCloseTo(30);
    expect(stack(p, inp(), 20, 'ap').stats.abilityPower).toBeCloseTo(30);
    expect(stack(p, inp(), 18, 'ad').stats.attackDamage).toBeCloseTo(18);
    expect(stack(p, inp(), 1, 'ad').stats.attackDamage).toBeCloseTo(1.8);
    const off = stack(p, inp({ aboveHealthThreshold: false }), 18, 'ap');
    expect(off.stats.abilityPower).toBe(0);
    expect(off.effects[0].modelled).toBe(true);
  });
  it('Conditioning starts at 12 min and returns the percent parts', () => {
    const p = pageOf(5);
    const early = stack(p, inp({ minutes: 11 }));
    expect(early.stats.armor).toBe(0);
    expect(early.armorPercent).toBe(0);
    const late = stack(p, inp({ minutes: 12 }));
    expect(late.stats).toMatchObject({ armor: 8, magicResist: 8 });
    expect(late.armorPercent).toBeCloseTo(0.03);
    expect(late.magicResistPercent).toBeCloseTo(0.03);
  });
  it('Waterwalking needs the river', () => {
    const p = pageOf(6);
    expect(stack(p, inp(), 18, 'ap').stats.moveSpeed).toBe(0);
    const on = stack(p, inp({ inRiver: true }), 18, 'ap');
    expect(on.stats).toMatchObject({ moveSpeed: 10 });
    expect(on.stats.abilityPower).toBeCloseTo(30);
    expect(stack(p, inp({ inRiver: true }), 1, 'ad').stats.attackDamage).toBeCloseTo(13 * 0.6);
  });
  it('Unflinching needs crowd control', () => {
    const p = pageOf(7);
    expect(stack(p, inp()).stats.armor).toBe(0);
    expect(stack(p, inp({ crowdControlled: true })).stats).toMatchObject({ armor: 10, magicResist: 10 });
  });
  it('Overgrowth: 3 health per full 8, plus 3.5% from 120', () => {
    const p = pageOf(8);
    expect(stack(p, inp({ minionsAbsorbed: 7 })).stats.hp).toBe(0);
    expect(stack(p, inp({ minionsAbsorbed: 17 })).stats.hp).toBe(6);
    const r = stack(p, inp({ minionsAbsorbed: 120 }));
    expect(r.stats.hp).toBe(45);
    expect(r.healthPercent).toBeCloseTo(0.035);
    expect(stack(p, inp({ minionsAbsorbed: 119 })).healthPercent).toBe(0);
  });
  it('Manaflow Band has a slider (max 10) of 25 mana', () => {
    const p = pageOf(9);
    expect(stackableRunes(p, trees).map((x) => [x.rune.key, x.max])).toEqual([['ManaflowBand', 10]]);
    expect(stack(p, inp({ runeStacks: { 9: 4 } })).stats.mana).toBe(100);
    expect(stack(p, inp({ runeStacks: { 9: 99 } })).stats.mana).toBe(250);
  });
  it('Biscuit Delivery: one per 2 min until 6 min', () => {
    const p = pageOf(10);
    const hp = (m: number) => stack(p, inp({ minutes: m })).stats.hp;
    expect([hp(1), hp(2), hp(5), hp(6), hp(40)]).toEqual([0, 30, 60, 90, 90]);
  });
  it('toggle runes carry toggle: true', () => {
    for (const id of [4, 5, 6, 7]) expect(stack(pageOf(id), inp()).effects[0].toggle).toBe(true);
    expect(stack(pageOf(8), inp()).effects[0].toggle).toBeUndefined();
  });
  it('Jack ignores gold per 10 and rounds adaptive AD', () => {
    const items = { ...emptyStats(), goldPer10: 5, hp: 1, armor: 1, attackDamage: 1, moveSpeed: 1 };
    expect(permanentRuneStats(pageOf(3), trees, 1, items, 'ap').jackStacks).toBe(4);
    expect(permanentRuneStats(pageOf(3), trees, 1, { ...items, mana: 1 }, 'ad').stats.attackDamage).toBe(4.8);
  });
  it('unreadable text is "not modelled" and adds 0', () => {
    const r = stack(pageOf(12), inp({ minutes: 30 }));
    expect(r.effects[0].modelled).toBe(false);
    expect(r.stats.armor).toBe(0);
  });
  it('sanitizes the new inputs', () => {
    const s = sanitizeStackInputs({ ...emptyStackInputs(), minionsAbsorbed: 1e9, aboveHealthThreshold: undefined as unknown as boolean });
    expect(s.minionsAbsorbed).toBe(9999);
    expect(s.aboveHealthThreshold).toBe(true);
    expect(sanitizeStackInputs({ ...emptyStackInputs(), minionsAbsorbed: -4 }).minionsAbsorbed).toBe(0);
  });
  it('reports which condition inputs are needed', () => {
    expect(conditionInputsNeeded(pageOf(4, 6), trees)).toEqual({ healthThresholdPercent: 70, aboveHealthThreshold: true, inRiver: true, crowdControlled: false, minionsAbsorbed: false });
    expect(conditionInputsNeeded(emptyRunePage(), trees)).toEqual({ healthThresholdPercent: null, aboveHealthThreshold: false, inRiver: false, crowdControlled: false, minionsAbsorbed: false });
  });
});

describe('calculateBuild with these runes', () => {
  const arg = (i: StackInputs) => ({ inputs: i, runeTrees: trees });
  const plain = calculateBuild(testChampion, 10, []);

  it('is unchanged without runes', () => {
    const r = calculateBuild(testChampion, 10, [], emptyRunePage(), arg(inp()));
    expect(r.total).toEqual(plain.total);
    expect(r.runeNotes).toEqual([]);
    expect(r.jackStacks).toBeNull();
  });
  it('Celerity raises bonus move speed only', () => {
    const boots = makeItem('Boots', 300, { moveSpeed: 45 });
    const base = calculateBuild(testChampion, 10, [boots]);
    const r = calculateBuild(testChampion, 10, [boots], pageOf(2), arg(inp()));
    expect(r.runes.moveSpeedPercent).toBeCloseTo(0.01);
    expect(r.moveSpeedUncapped).toBeCloseTo((340 + 45 * 1.07) * (1 + 0.01 * 1.07));
    expect(base.moveSpeedUncapped).toBeCloseTo(385);
    expect(r.runeNotes[0].name).toBe('Celerity');
  });
  it('Transcendence and Jack feed From runes; Jack exposes its stacks', () => {
    const item = makeItem('Mixed', 1000, { hp: 100, armor: 10 });
    const r = calculateBuild(testChampion, 8, [item], pageOf(1, 3), arg(inp()));
    expect(r.runes.abilityHaste).toBe(5 + 5 + 2);
    expect(r.jackStacks).toBe(2);
    expect(r.total.abilityHaste).toBe(12);
  });
  it('Conditioning applies its percent to total armor and magic resist', () => {
    const item = makeItem('Plate', 1000, { armor: 100 });
    const r = calculateBuild(testChampion, 1, [item], pageOf(5), arg(inp({ minutes: 20 })));
    const flat = 30 + 100 + 8;
    expect(r.total.armor).toBeCloseTo(flat * 1.03);
    expect(r.total.magicResist).toBeCloseTo((32 + 8) * 1.03);
    expect(r.stacks.armor).toBeCloseTo(8 + flat * 0.03);
  });
  it('Overgrowth applies its percent to total health', () => {
    const r = calculateBuild(testChampion, 1, [makeItem('Heart', 1000, { hp: 400 })], pageOf(8), arg(inp({ minionsAbsorbed: 120 })));
    expect(r.total.hp).toBeCloseTo((600 + 400 + 45) * 1.035);
  });
});
