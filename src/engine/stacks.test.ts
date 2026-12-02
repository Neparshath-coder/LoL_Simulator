import { describe, expect, it } from 'vitest';
import { calculateBuild } from './build';
import { makeItem, testChampion } from './fixtures';
import { emptyRunePage } from './runes';
import {
  emptyStackInputs, parseConqueror, parseGlory, parseLegendAlacrity, parseLegendBloodline, parseLegendHaste,
  parseGatheringStorm, parseGrislyMementos, parseLethalTempo, parseOmnivampStacks, parseRelentlessHunter, parseUltimateHunter, sanitizeStackInputs,
  stackStats, stackableRunes, takedowns, uniqueTakedowns, type StackInputs,
} from './stacks';
import type { Champion, Rune, RuneTree } from '../types';

// Raw Data Dragon HTML (patch 16.23.1).
const CONQUEROR = "Basic attacks or spells that deal damage to an enemy champion grant 2 stacks of Conqueror for 5s, gaining 1.8-4 <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Adaptive'><font color='#48C4B7'>Adaptive Force</font></lol-uikit-tooltipped-keyword> per stack. Stacks up to 12 times. Ranged champions gain only 1 stack per basic attack.<br><br>When fully stacked, heal for 8% of the damage you deal to champions (5% for ranged champions).";
const LETHAL = "Attacking an enemy champion grants you [6% Melee || 4% Ranged] Attack Speed for 6 seconds, up to 6. At max stacks, deal [9 - 30 Melee || 6 - 24 Ranged] <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_AdaptiveDmg'>bonus adaptive damage On-Attack, increased by 1% per 1% Bonus Attack Speed</lol-uikit-tooltipped-keyword>.";
const ALACRITY = "Gain 3% attack speed plus an additional 1.5% for every <i>Legend</i> stack (<statGood>max 10 stacks</statGood>).<br><br>Earn progress toward <i>Legend</i> stacks for every champion takedown.";
const HASTE = "Gain 1.5 basic ability haste for every <i>Legend</i> stack (<statGood>max 10 stacks</statGood>).<br><br>Earn progress.";
const BLOODLINE = "Gain <scaleAD>0.45% Life Steal</scaleAD> for every <i>Legend</i> stack (<statGood>max 15 stacks</statGood>). At maximum <i>Legend</i> stacks, gain <scaleHealth>85 max health</scaleHealth>.<br><br>Earn progress.";
const RELENTLESS = "Gain <speed>8 Move Speed</speed> out of combat per <i>Bounty Hunter</i> stack. <i>Bounty Hunter</i> stacks are earned the first time you get a takedown on each enemy champion.";
const ULTIMATE = "Your ultimate gains <attention>6</attention> Ability Haste, plus an additional <attention>5</attention> Ability Haste per <i>Bounty Hunter</i> stack. <i>Bounty Hunter</i> stacks are earned.";
const GRISLY = "Collect 1 memento on champion <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Takedown'>takedowns</lol-uikit-tooltipped-keyword>, up to 18 total.<br><br>Gain 6 Trinket Haste for each collected. In game modes where vision Trinkets do not exist, instead gain 3 Summoner Spell Haste.";
const STORM = "Every 10 min gain AP or AD, <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Adaptive'><font color='#48C4B7'>adaptive</font></lol-uikit-tooltipped-keyword>.<br><br><i>10 min</i>: + 8 AP or 5 AD <br><i>20 min</i>: + 24 AP or 14 AD<br><i>30 min</i>: + 48 AP or 29 AD<br><i>40 min</i>: + 80 AP or 48 AD<br><i>50 min</i>: + 120 AP or 72 AD<br><i>60 min</i>: + 168 AP or 101 AD<br>etc...";
const DARK_SEAL = "<mainText><stats><attention>15</attention> Ability Power<br><attention>50</attention> Health</stats><br><br><passive>Glory</passive><br><keyword>Takedowns</keyword> grant <passive>Glory</passive>, up to 10. 5 <passive>Glory</passive> is lost on death.<br>Gain <scaleAP>4 Ability Power</scaleAP> per <passive>Glory</passive>.</mainText>";
const MEJAI = "<mainText><stats><attention>20</attention> Ability Power<br><attention>100</attention> Health</stats><br><br><passive>Glory</passive><br><keyword>Takedowns</keyword> grant <passive>Glory</passive>, up to 25. 10 <passive>Glory</passive> is lost on death.<br>Gain <scaleAP>5 Ability Power</scaleAP> per <passive>Glory</passive> and <speed>10% Move Speed</speed> at 10 or higher <passive>Glory</passive>.</mainText>";
const GREAVES = "<mainText><stats><attention>45</attention> Move Speed<br><attention>4%</attention> Omnivamp</stats><br><br><passive>Slay</passive><br>Gain 0.6% Omnivamp on Champion takedown, stacking up to 10 times.</mainText>";

describe('parsers', () => {
  it('parse the real Data Dragon strings', () => {
    expect(parseConqueror(CONQUEROR)).toEqual({ apMin: 1.8, apMax: 4, maxStacks: 12 });
    expect(parseLethalTempo(LETHAL)).toEqual({ melee: 0.06, ranged: 0.04, maxStacks: 6 });
    expect(parseLegendAlacrity(ALACRITY)).toEqual({ base: 0.03, perStack: 0.015, maxStacks: 10 });
    expect(parseLegendHaste(HASTE)).toEqual({ perStack: 1.5, maxStacks: 10 });
    expect(parseLegendBloodline(BLOODLINE)).toEqual({ lifeStealPerStack: 0.0045, maxStacks: 15, healthAtMax: 85 });
    expect(parseRelentlessHunter(RELENTLESS)).toEqual({ moveSpeedPerStack: 8 });
    expect(parseUltimateHunter(ULTIMATE)).toEqual({ base: 6, perStack: 5 });
    const storm = parseGatheringStorm(STORM);
    expect(storm).toHaveLength(6);
    expect(storm?.[0]).toEqual({ minutes: 10, ap: 8, ad: 5 });
    expect(storm?.[5]).toEqual({ minutes: 60, ap: 168, ad: 101 });
    expect(parseGrislyMementos(GRISLY)).toEqual({ maxStacks: 18, hastePerStack: 6 });
    expect(parseGlory(DARK_SEAL)).toEqual({ apPerGlory: 4, maxGlory: 10, moveSpeedPercent: 0, moveSpeedAtGlory: 0, lossPerDeath: 5 });
    expect(parseGlory(MEJAI)).toEqual({ apPerGlory: 5, maxGlory: 25, moveSpeedPercent: 0.1, moveSpeedAtGlory: 10, lossPerDeath: 10 });
    expect(parseOmnivampStacks(GREAVES)).toEqual({ perStack: 0.006, maxStacks: 10 });
  });

  it('return null when the text does not match', () => {
    for (const f of [parseConqueror, parseLethalTempo, parseLegendAlacrity, parseLegendHaste, parseLegendBloodline,
      parseRelentlessHunter, parseUltimateHunter, parseGrislyMementos, parseGatheringStorm, parseGlory, parseOmnivampStacks]) {
      expect(f('Something completely different.')).toBeNull();
    }
    expect(parseGrislyMementos('Collect 1 memento, up to 18 total.')).toBeNull();
    expect(parseGrislyMementos('Gain 6 Trinket Haste for each collected.')).toBeNull();
    expect(parseGlory('Gain  Ability Power per Glory.')).toBeNull();
  });
});

describe('inputs', () => {
  it('sanitises and derives takedowns', () => {
    const s = sanitizeStackInputs({ ...emptyStackInputs(), kills: -3, assists: 2.9, outOfCombat: true, minutes: 12.7, runeStacks: { 1: -1, 2: 3.7 } });
    expect(s).toEqual({ kills: 0, assists: 2, outOfCombat: true, minutes: 12, runeStacks: { 1: 0, 2: 3 }, aboveHealthThreshold: true, inRiver: false, crowdControlled: false, minionsAbsorbed: 0, deaths: 0, hubrisBuffActive: true, veigarSpellHits: 0, epicMonsters: 0, largeUnits: 0, otherUnitsKilled: 0 });
    expect(sanitizeStackInputs({ ...emptyStackInputs(), minutes: 500 }).minutes).toBe(90);
    expect(sanitizeStackInputs({ ...emptyStackInputs(), minutes: -3 }).minutes).toBe(0);
    expect(sanitizeStackInputs({ ...emptyStackInputs(), minutes: NaN }).minutes).toBe(0);
    expect(takedowns({ ...emptyStackInputs(), kills: 3, assists: 4 })).toBe(7);
    expect(uniqueTakedowns({ ...emptyStackInputs(), kills: 3, assists: 4 })).toBe(5);
    expect(uniqueTakedowns({ ...emptyStackInputs(), kills: 1, assists: 1 })).toBe(2);
  });
});

// --- fixtures for runes ---
const rune = (id: number, key: string, longDesc: string): Rune => ({ id, key, name: key, icon: '', shortDesc: '', longDesc });
const runes = {
  conq: rune(1, 'Conqueror', CONQUEROR),
  lethal: rune(2, 'LethalTempo', LETHAL),
  alac: rune(3, 'LegendAlacrity', ALACRITY),
  blood: rune(4, 'LegendBloodline', BLOODLINE),
  haste: rune(5, 'LegendHaste', HASTE),
  relentless: rune(6, 'RelentlessHunter', RELENTLESS),
  ultimate: rune(7, 'UltimateHunter', ULTIMATE),
  broken: rune(8, 'Conqueror', 'unreadable'),
  grisly: rune(9, 'GrislyMementos', GRISLY),
  storm: rune(10, 'GatheringStorm', STORM),
};
const tree = (id: number, slots: Rune[][]): RuneTree => ({ id, key: `T${id}`, name: `T${id}`, icon: '', slots });
const trees = [
  tree(100, [[runes.conq, runes.lethal], [runes.alac], [runes.blood], [runes.haste]]),
  tree(200, [[], [runes.relentless], [runes.ultimate, runes.grisly], []]),
  tree(300, [[runes.storm]]),
];
type Page = ReturnType<typeof emptyRunePage>;
const page = (o: Partial<Page>): Page => ({ ...emptyRunePage(), ...o });
const inputs = (o: Partial<StackInputs> = {}): StackInputs => ({ ...emptyStackInputs(), ...o });
const run = (c: Champion, lvl: number, items: ReturnType<typeof makeItem>[], p: Page, i: StackInputs, a: 'ad' | 'ap' = 'ad') =>
  stackStats(c, lvl, items, p, trees, i, a);

describe('stackableRunes', () => {
  it('lists chosen runes with a readable text and their max', () => {
    const p = page({ primaryTreeId: 100, keystoneId: 1, primaryRuneIds: [3, 4, 5], secondaryTreeId: 200, secondaryRuneIds: [6, null] });
    const list = stackableRunes(p, trees);
    expect(list.map((x) => [x.rune.key, x.max])).toEqual([
      ['Conqueror', 12], ['LegendAlacrity', 10], ['LegendBloodline', 15], ['LegendHaste', 10],
    ]);
    expect(stackableRunes(emptyRunePage(), trees)).toEqual([]);
    expect(stackableRunes(page({ keystoneId: 8 }), [tree(1, [[runes.broken]])])).toEqual([]);
  });
});

describe('rune effects', () => {
  it('Conqueror scales linearly by level, AD = 0.6 x AP, clamps to max', () => {
    const p = page({ keystoneId: 1 });
    const ap1 = run(testChampion, 1, [], p, inputs({ runeStacks: { 1: 12 } }), 'ap');
    expect(ap1.stats.abilityPower).toBeCloseTo(1.8 * 12);
    const ap18 = run(testChampion, 18, [], p, inputs({ runeStacks: { 1: 99 } }), 'ap');
    expect(ap18.stats.abilityPower).toBeCloseTo(4 * 12);
    const ad = run(testChampion, 18, [], p, inputs({ runeStacks: { 1: 5 } }), 'ad');
    expect(ad.stats.attackDamage).toBeCloseTo(4 * 5 * 0.6);
    expect(ad.effects[0].stacks).toBe(5);
  });

  it('Lethal Tempo uses melee or ranged', () => {
    const p = page({ keystoneId: 2 });
    const melee = run(testChampion, 1, [], p, inputs({ runeStacks: { 2: 6 } }));
    expect(melee.stats.bonusAttackSpeed).toBeCloseTo(0.36);
    const ranged = { ...testChampion, stats: { ...testChampion.stats, base: { ...testChampion.stats.base, attackRange: 550 } } };
    expect(run(ranged, 1, [], p, inputs({ runeStacks: { 2: 6 } })).stats.bonusAttackSpeed).toBeCloseTo(0.24);
  });

  it('Legend runes', () => {
    const p = page({ primaryRuneIds: [3, 4, 5] });
    const zero = run(testChampion, 1, [], p, inputs());
    expect(zero.stats.bonusAttackSpeed).toBeCloseTo(0.03);
    const full = run(testChampion, 1, [], p, inputs({ runeStacks: { 3: 10, 4: 15, 5: 10 } }));
    expect(full.stats.bonusAttackSpeed).toBeCloseTo(0.18);
    expect(full.stats.lifeSteal).toBeCloseTo(0.0675);
    expect(full.stats.hp).toBe(85);
    expect(full.stats.abilityHaste).toBe(0);
    expect(full.stats.basicAbilityHaste).toBeCloseTo(15);
    expect(full.effects.find((e) => e.name === 'LegendHaste')?.modelled).toBe(true);
    expect(run(testChampion, 1, [], p, inputs({ runeStacks: { 4: 14 } })).stats.hp).toBe(0);
  });

  it('Relentless Hunter needs out of combat; Ultimate Hunter gives ultimate haste', () => {
    const p = page({ secondaryTreeId: 200, secondaryRuneIds: [6, 7] });
    const inCombat = run(testChampion, 1, [], p, inputs({ kills: 2, assists: 1 }));
    expect(inCombat.stats.moveSpeed).toBe(0);
    const out = run(testChampion, 1, [], p, inputs({ kills: 9, assists: 1, outOfCombat: true }));
    expect(out.stats.moveSpeed).toBe(40);
    const ult = out.effects.find((e) => e.name === 'UltimateHunter');
    expect(ult?.modelled).toBe(true);
    expect(ult?.summary).toContain('31');
    expect(out.stats.ultimateAbilityHaste).toBe(31);
    expect(out.stats.abilityHaste).toBe(0);
  });

  it('Grisly Mementos counts all takedowns, caps at 18, is text only and has no slider', () => {
    const p = page({ secondaryTreeId: 200, secondaryRuneIds: [9, null] });
    const find = (r: ReturnType<typeof run>) => r.effects.find((e) => e.name === 'GrislyMementos');
    const some = run(testChampion, 1, [], p, inputs({ kills: 3, assists: 2 }));
    expect(find(some)).toMatchObject({ stacks: 5, maxStacks: 18, modelled: false, approx: false, source: 'rune' });
    expect(find(some)?.summary).toContain('+30 trinket haste');
    const big = run(testChampion, 1, [], p, inputs({ kills: 50, assists: 50 }));
    expect(find(big)?.stacks).toBe(18);
    expect(find(big)?.summary).toContain('+108 trinket haste');
    const none = run(testChampion, 1, [], emptyRunePage(), inputs({ kills: 50 }));
    expect(none.stats).toEqual(run(testChampion, 1, [], p, inputs()).stats);
    expect(big.stats).toEqual(none.stats);
    expect(stackableRunes(p, trees)).toEqual([]);
    expect(find(none)).toBeUndefined();
    const broken = stackStats(testChampion, 1, [], page({ keystoneId: 9 }), [tree(1, [[rune(9, 'GrislyMementos', 'unreadable')]])], inputs(), 'ad');
    expect(broken.effects[0].modelled).toBe(false);
  });

  it('Gathering Storm: table rows, adaptive, extrapolation, cap', () => {
    const p = page({ keystoneId: 10 });
    const at = (minutes: number, a: 'ad' | 'ap' = 'ap') => run(testChampion, 1, [], p, inputs({ minutes }), a);
    expect(at(9).stats.abilityPower).toBe(0);
    expect(at(10).stats.abilityPower).toBe(8);
    expect(at(25).stats.abilityPower).toBe(24);
    const ad25 = at(25, 'ad');
    expect(ad25.stats.attackDamage).toBe(14);
    expect(ad25.stats.abilityPower).toBe(0);
    expect(ad25.effects[0]).toMatchObject({ stacks: 2, maxStacks: null, modelled: true, approx: false });
    expect(at(60).stats.abilityPower).toBe(168);
    const r70 = at(70);
    expect(r70.stats.abilityPower).toBe(224);
    expect(r70.effects[0].approx).toBe(true);
    expect(at(70, 'ad').stats.attackDamage).toBeCloseTo(224 * 0.6);
    expect(at(90).stats.abilityPower).toBe(360);
    expect(stackableRunes(p, trees)).toEqual([]);
    const without = run(testChampion, 1, [], emptyRunePage(), inputs({ minutes: 60 }), 'ap');
    expect(without.effects).toEqual([]);
    expect(without.stats.abilityPower).toBe(0);
    const b = calculateBuild(testChampion, 1, [makeItem('AP', 1, { abilityPower: 50 })], p, { inputs: inputs({ minutes: 20 }), runeTrees: trees });
    expect(b.total.abilityPower).toBe(50 + 24);
  });

  it('lists an unreadable rune as not modelled and adds nothing', () => {
    const r = stackStats(testChampion, 1, [], page({ keystoneId: 8 }), [tree(1, [[runes.broken]])], inputs(), 'ad');
    expect(r.effects[0].modelled).toBe(false);
    expect(r.stats.attackDamage).toBe(0);
  });
});

describe('item effects', () => {
  const darkSeal = makeItem('Dark Seal', 350, {}, { id: '1082', description: DARK_SEAL });
  const mejai = makeItem('Mejai Soulstealer', 1500, {}, { id: '3041', description: MEJAI });
  const greaves = makeItem('Greaves', 2500, {}, { id: '3008', description: GREAVES });
  const hubris = makeItem('Hubris', 3000, {}, { id: '6697', description: 'x' });
  const p = emptyRunePage();

  it('Dark Seal: 2 Glory per kill, 1 per assist, max 10', () => {
    expect(run(testChampion, 1, [darkSeal], p, inputs({ kills: 1, assists: 2 })).stats.abilityPower).toBe(16);
    expect(run(testChampion, 1, [darkSeal], p, inputs({ kills: 20 })).stats.abilityPower).toBe(40);
  });

  it('Mejai: 4 / 2 Glory, move speed at 10 Glory; wins over Dark Seal', () => {
    const low = run(testChampion, 1, [darkSeal, mejai], p, inputs({ kills: 1, assists: 2 }));
    expect(low.stats.abilityPower).toBe(40); // 8 Glory x 5, Dark Seal ignored
    expect(low.stats.moveSpeedPercent).toBe(0);
    expect(low.effects).toHaveLength(1);
    const high = run(testChampion, 1, [mejai], p, inputs({ kills: 3 }));
    expect(high.stats.abilityPower).toBe(60);
    expect(high.stats.moveSpeedPercent).toBeCloseTo(0.1);
    expect(run(testChampion, 1, [mejai], p, inputs({ kills: 50 })).stats.abilityPower).toBe(125);
  });

  it('Greaves: omnivamp by takedowns, max 10, duplicates count once', () => {
    const r = run(testChampion, 1, [greaves, greaves], p, inputs({ kills: 3, assists: 1 }));
    expect(r.stats.omnivamp).toBeCloseTo(0.024);
    expect(run(testChampion, 1, [greaves], p, inputs({ kills: 30 })).stats.omnivamp).toBeCloseTo(0.06);
  });

  it('Hubris: constants, melee vs ranged, needs a takedown', () => {
    expect(run(testChampion, 1, [hubris], p, inputs()).stats.attackDamage).toBe(0);
    expect(run(testChampion, 1, [hubris], p, inputs({ kills: 2 })).stats.attackDamage).toBe(21);
    const ranged = { ...testChampion, stats: { ...testChampion.stats, base: { ...testChampion.stats.base, attackRange: 550 } } };
    expect(run(ranged, 1, [hubris], p, inputs({ kills: 2 })).stats.attackDamage).toBe(14);
  });

  it('no effects without the source', () => {
    const r = run(testChampion, 1, [], p, inputs({ kills: 5 }));
    expect(r.effects).toEqual([]);
  });
});

describe('champion effects', () => {
  const ch = (id: string): Champion => ({ ...testChampion, id });
  it('Veigar: 5 AP per takedown', () => {
    expect(run(ch('Veigar'), 1, [], emptyRunePage(), inputs({ kills: 2, assists: 1 })).stats.abilityPower).toBe(15);
  });
  it('Swain: 15 health per takedown', () => {
    expect(run(ch('Swain'), 1, [], emptyRunePage(), inputs({ kills: 2 })).stats.hp).toBe(30);
  });
  it('Bel Veth: attack speed per stack scales by level', () => {
    expect(run(ch('Belveth'), 1, [], emptyRunePage(), inputs({ kills: 1 })).stats.bonusAttackSpeed).toBeCloseTo(0.002);
    expect(run(ch('Belveth'), 18, [], emptyRunePage(), inputs({ kills: 1 })).stats.bonusAttackSpeed).toBeCloseTo(0.04);
  });
  it('Rengar: (trophies+1)^2 percent, max 5 trophies', () => {
    expect(run(ch('Rengar'), 1, [], emptyRunePage(), inputs()).bonusAdPercent).toBeCloseTo(0.01);
    expect(run(ch('Rengar'), 1, [], emptyRunePage(), inputs({ kills: 9 })).bonusAdPercent).toBeCloseTo(0.36);
  });
});

describe('calculateBuild with stacks', () => {
  it('is unchanged without stacks and has a zero stacks block', () => {
    const item = makeItem('A', 1, { attackDamage: 10 });
    const r = calculateBuild(testChampion, 5, [item]);
    expect(r.stacks.attackDamage).toBe(0);
    const withEmpty = calculateBuild(testChampion, 5, [item], emptyRunePage(), { inputs: emptyStackInputs(), runeTrees: trees });
    expect(withEmpty.total).toEqual(r.total);
  });

  it('adds stack stats to the total and feeds move speed and attack speed formulas', () => {
    const p = page({ keystoneId: 2, secondaryTreeId: 200, secondaryRuneIds: [6, null] });
    const r = calculateBuild(testChampion, 1, [makeItem('Boots', 300, { moveSpeed: 25, moveSpeedPercent: 0.04 })], p, {
      inputs: inputs({ kills: 2, outOfCombat: true, runeStacks: { 2: 6 } }), runeTrees: trees,
    });
    expect(r.stacks.moveSpeed).toBe(16);
    expect(r.total.moveSpeed).toBeCloseTo((340 + 25 + 16) * 1.04);
    expect(r.total.bonusAttackSpeed).toBeCloseTo(0.36);
    expect(r.attackSpeed).toBeCloseTo(0.7 * 1.36);
  });

  it('Rengar percentage applies to bonus AD from items, runes and stacks', () => {
    const rengar: Champion = { ...testChampion, id: 'Rengar' };
    const hubris = makeItem('Hubris', 3000, { attackDamage: 100 }, { id: '6697' });
    const r = calculateBuild(rengar, 1, [hubris], emptyRunePage(), { inputs: inputs({ kills: 5 }), runeTrees: trees });
    // Hubris stacks: 15 + 3*5 = 30 AD; bonus AD = 100 + 30; 36 % of 130 = 46.8
    expect(r.stacks.attackDamage).toBeCloseTo(30 + 46.8);
    expect(r.total.attackDamage).toBeCloseTo(60 + 100 + 30 + 46.8);
  });
});

describe('extra coverage', () => {
  const rengar: Champion = { ...testChampion, id: 'Rengar' };
  const build = (c: Champion, items: ReturnType<typeof makeItem>[], p: Page, i: StackInputs) =>
    calculateBuild(c, 1, items, p, { inputs: i, runeTrees: trees });

  it('caps kills and assists at 999', () => {
    const s = sanitizeStackInputs({ ...emptyStackInputs(), kills: 1e9, assists: Infinity, outOfCombat: false, minutes: 0, runeStacks: {} });
    expect(s.kills).toBe(999);
    expect(s.assists).toBe(0);
    const r = run({ ...testChampion, id: 'Veigar' }, 1, [], emptyRunePage(), inputs({ kills: 1e12 }));
    expect(r.stats.abilityPower).toBe(5 * 999);
  });

  it('Conqueror AD flows into the Rengar percentage', () => {
    const r = build(rengar, [], page({ keystoneId: 1 }), inputs({ kills: 5, runeStacks: { 1: 10 } }));
    const conq = 10 * 1.8 * 0.6; // level 1
    expect(r.runes.attackDamage).toBe(0);
    expect(r.stacks.attackDamage).toBeCloseTo(conq * 1.36);
  });

  it('Conqueror adaptive type follows the items', () => {
    const p = page({ keystoneId: 1 });
    const i = inputs({ runeStacks: { 1: 10 } });
    const ap = build(testChampion, [makeItem('AP', 1, { abilityPower: 50 })], p, i);
    expect(ap.stacks.abilityPower).toBeCloseTo(18);
    expect(ap.stacks.attackDamage).toBe(0);
    const ad = build(testChampion, [makeItem('AD', 1, { attackDamage: 50 })], p, i);
    expect(ad.stacks.attackDamage).toBeCloseTo(10.8);
    expect(ad.stacks.abilityPower).toBe(0);
  });

  it('move speed soft cap and attack speed cap include stack contributions', () => {
    const p = page({ secondaryTreeId: 200, secondaryRuneIds: [6, null] });
    const ms = build(testChampion, [makeItem('Fast', 1, { moveSpeed: 150 })], p, inputs({ kills: 5, outOfCombat: true }));
    expect(ms.moveSpeedUncapped).toBeCloseTo(340 + 150 + 40);
    expect(ms.total.moveSpeed).toBeLessThan(ms.moveSpeedUncapped);
    const as = build(testChampion, [makeItem('AS', 1, { bonusAttackSpeed: 3 })], page({ keystoneId: 2 }), inputs({ runeStacks: { 2: 6 } }));
    expect(as.attackSpeedUncapped).toBeCloseTo(0.7 * (1 + 3 + 0.36));
    expect(as.attackSpeed).toBe(2.5);
  });

  it('Immortal Path (3168) gives omnivamp', () => {
    const ip = makeItem('Immortal Path', 1, {}, { id: '3168', description: GREAVES });
    expect(run(testChampion, 1, [ip], emptyRunePage(), inputs({ kills: 2 })).stats.omnivamp).toBeCloseTo(0.012);
  });

  it('an unreadable item description is not modelled and adds 0', () => {
    const bad = makeItem('Dark Seal', 1, {}, { id: '1082', description: 'nothing useful' });
    const r = run(testChampion, 1, [bad], emptyRunePage(), inputs({ kills: 5 }));
    expect(r.effects).toHaveLength(1);
    expect(r.effects[0].modelled).toBe(false);
    expect(r.stats.abilityPower).toBe(0);
  });

  it('Relentless Hunter caps at 5 stacks through calculateBuild', () => {
    const p = page({ secondaryTreeId: 200, secondaryRuneIds: [6, null] });
    expect(build(testChampion, [], p, inputs({ kills: 20, outOfCombat: true })).stacks.moveSpeed).toBe(40);
  });

  it('Legend Alacrity and Bloodline clamp above max', () => {
    const p = page({ primaryRuneIds: [3, 4, null] });
    const r = run(testChampion, 1, [], p, inputs({ runeStacks: { 3: 99, 4: 99 } }));
    expect(r.stats.bonusAttackSpeed).toBeCloseTo(0.18);
    expect(r.stats.lifeSteal).toBeCloseTo(0.0675);
    expect(r.stats.hp).toBe(85);
  });

  it('NaN and Infinity inputs give finite stats', () => {
    const p = page({ keystoneId: 1, primaryRuneIds: [3, null, null] });
    const bad = { ...emptyStackInputs(), kills: NaN, assists: Infinity, outOfCombat: true, minutes: NaN, runeStacks: { 1: NaN, 3: Infinity } } as StackInputs;
    const r = run({ ...testChampion, id: 'Veigar' }, 5, [], p, bad);
    for (const v of Object.values(r.stats)) expect(Number.isFinite(v)).toBe(true);
  });
});
