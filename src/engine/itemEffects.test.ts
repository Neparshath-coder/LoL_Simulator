import { describe, expect, it } from 'vitest';
import type { Champion, Item, StatBlock } from '../types';
import { calculateBuild } from './build';
import { damageMultiplier } from './derived';
import { makeItem, testChampion } from './fixtures';
import { DD_ITEM } from './itemEffects.fixtures';
import * as fx from './itemEffects';
import { clampSlider, differs, emptyItemEffectInputs, itemEffectSliders, byLevelBreakpoints, byLevelInterpolation, sliderValue, terminusLightPerStack } from './itemEffects';

/** Item with the real Data Dragon id, name and description and hand-picked stats. */
function real(id: string, stats: Partial<StatBlock> = {}, description?: string): Item {
  const dd = DD_ITEM[id];
  return makeItem(dd.name, 1000, stats, { id, name: dd.name, description: description ?? dd.description });
}
const ranged: Champion = { ...testChampion, id: 'Ranged', stats: { ...testChampion.stats, base: { ...testChampion.stats.base, attackRange: 550 } } };
const mage: Champion = { ...testChampion, id: 'Mage', tags: ['Mage'] };
const line = (r: ReturnType<typeof calculateBuild>, id: string) => r.itemEffects.find((l) => l.id === id);
const desc = (id: string) => DD_ITEM[id].description;

describe('parsers (real Data Dragon text, patch 16.23.1)', () => {
  it('regen and haste', () => {
    expect(fx.parseHealthRegen5(desc('1054'))).toBe(4);
    expect(fx.parseHealthRegen5(desc('2051'))).toBe(20);
    expect(fx.parseManaRegenPerSecond(desc('1056'))).toBe(5);
    expect(fx.parseManaRegen5(desc('3112'))).toBe(10);
    expect(fx.parseBasicHaste(desc('3161'))).toBe(25);
    expect(fx.parseUltimateHaste(desc('2512'))).toBe(30);
    expect(fx.parseUltimateHaste(desc('3073'))).toBe(30);
    expect(fx.parseUltimateHaste(desc('3118'))).toBe(20);
    expect(fx.parseSummonerHaste(desc('3158'))).toBe(10);
    expect(fx.parseSummonerHaste(desc('3171'))).toBe(20);
  });
  it('stat based passives', () => {
    expect(fx.parseTyranny(desc('2501'))).toBeCloseTo(0.025);
    expect(fx.parseRetribution(desc('2501'))).toBeCloseTo(0.1);
    expect(fx.parseVoidInfusion(desc('4633'))).toBeCloseTo(0.02);
    expect(fx.parseBonusDamageMax(desc('4633'))).toBeCloseTo(0.08);
    expect(fx.parseBonusDamageMax(desc('3147'))).toBeCloseTo(0.06);
    expect(fx.parseBonusDamageMax(desc('6653'))).toBeCloseTo(0.06);
    expect(fx.parseArchangelAwe(desc('3003'))).toBeCloseTo(0.01);
    expect(fx.parseWarmogVitality(desc('3083'))).toBeCloseTo(0.12);
    expect(fx.parseRodOfAges(desc('6657'))).toEqual({ health: 10, mana: 30, ap: 3, maxStacks: 10 });
    expect(fx.parseHeartsteel(desc('3084'))).toEqual({ flat: 70, percent: 0.06, share: 0.1 });
    expect(fx.parseYunTalCap(desc('3032'))).toBeCloseTo(0.25);
    expect(fx.parseFlurry(desc('3032'))).toBeCloseTo(0.3);
    expect(fx.parseDawncore(desc('6621'))).toEqual({ hsp: 0.02, ap: 15, per: 1 });
    expect(fx.parseNoxianFervor(desc('3170'))).toBeCloseTo(0.05);
    expect(fx.parseBoundlessVitality(desc('3065'))).toBeCloseTo(0.25);
    expect(fx.parseMagicalOpus(desc('3089'))).toBeCloseTo(0.3);
  });
  it('manaflow max', () => {
    for (const id of ['3070', '3003', '3004', '3119', '2526']) expect(fx.parseManaflowMax(desc(id))).toBe(360);
  });
  it('situational passives', () => {
    expect(fx.parseMawOmnivamp(desc('3156'))).toBeCloseTo(0.1);
    expect(fx.parseDevotion(desc('3190'))).toEqual([290, 360]);
    expect(fx.parseBlackfire(desc('2503'))).toBeCloseTo(0.04);
    expect(fx.parseFocusedWill(desc('3161'))).toEqual({ perStack: 0.03, maxStacks: 4 });
    expect(fx.parseSeethingStrike(desc('3124'))).toEqual({ perStack: 0.08, maxStacks: 4 });
    expect(fx.parseSanctify(desc('3504'))).toBeCloseTo(0.25);
    expect(fx.parseFanfareMoveSpeed(desc('2524'))).toBe(20);
    expect(fx.parseSharpshooter(desc('3094'))).toBeCloseTo(0.35);
    expect(fx.parseBolt(desc('3095'))).toBeCloseTo(0.45);
    expect(fx.parseShipwrecker(desc('3742'))).toBe(20);
    expect(fx.parseQuicken(desc('3078'))).toBe(20);
    expect(fx.parseRapids(desc('6616'))).toEqual({ ap: 40, haste: 15 });
    expect(fx.parseProtoplasm(desc('2525'))).toEqual({ moveSpeed: 0.1, tenacity: 0.25 });
    expect(fx.parseActualizerProgression(desc('2522'))).toBeCloseTo(0.3);
    expect(fx.parseMagnification(desc('2523'))).toBeCloseTo(0.1);
    expect(fx.parseArcaneAim(desc('2523'))).toBe(100);
    expect(fx.parseJakSho(desc('6665'))).toBeCloseTo(0.3);
    expect(fx.parseSteadfast(desc('4401'))).toEqual({ magicResist: 70, moveSpeed: 0.06 });
    expect(fx.parseDarkPen(desc('3302'))).toBeCloseTo(0.1);
    expect(fx.parseImmortalAbove(desc('3168'))).toBeCloseTo(0.04);
    expect(fx.parseImmortalBelow(desc('3168'))).toBeCloseTo(0.12);
    expect(fx.parseElixirIron(desc('2138'))).toEqual({ health: 300, tenacity: 0.25 });
    expect(fx.parseElixirSorcery(desc('2139'))).toEqual({ ap: 50, manaRegen: 0.15 });
    expect(fx.parseElixirWrath(desc('2140'))).toBe(30);
  });
  it('return null when the text has no number or does not match', () => {
    const all = [
      fx.parseHealthRegen5, fx.parseManaRegen5, fx.parseManaRegenPerSecond, fx.parseBasicHaste, fx.parseUltimateHaste, fx.parseSummonerHaste,
      fx.parseTyranny, fx.parseRetribution, fx.parseVoidInfusion, fx.parseBonusDamageMax, fx.parseArchangelAwe, fx.parseWarmogVitality,
      fx.parseManaflowMax, fx.parseRodOfAges, fx.parseHeartsteel, fx.parseYunTalCap, fx.parseFlurry, fx.parseDawncore, fx.parseNoxianFervor,
      fx.parseBoundlessVitality, fx.parseMagicalOpus, fx.parseMawOmnivamp, fx.parseDevotion, fx.parseBlackfire, fx.parseFocusedWill,
      fx.parseSeethingStrike, fx.parseSanctify, fx.parseFanfareMoveSpeed, fx.parseSharpshooter, fx.parseBolt, fx.parseShipwrecker, fx.parseQuicken,
      fx.parseRapids, fx.parseProtoplasm, fx.parseActualizerProgression, fx.parseMagnification, fx.parseArcaneAim, fx.parseJakSho,
      fx.parseSteadfast, fx.parseDarkPen, fx.parseImmortalAbove, fx.parseImmortalBelow, fx.parseElixirIron, fx.parseElixirSorcery, fx.parseElixirWrath,
    ];
    for (const f of all) expect(f('Something completely different.')).toBeNull();
    // Empty number placeholders in the real text.
    expect(fx.parseDawncore('Gain  Heal and Shield Power and  Ability Power per  Base Mana Regen.')).toBeNull();
    expect(fx.parseWarmogVitality('Gain bonus Health equal to  of your Item Health (0).')).toBeNull();
  });
});

describe('helpers', () => {
  it('byLevelInterpolation: linear 1 to 18, same slope to 20, clamped to 1..20', () => {
    const f = (l: number): number => byLevelInterpolation(110, 280, l);
    expect(f(1)).toBe(110);
    expect(f(8)).toBeCloseTo(110 + (170 * 7) / 17);
    expect(f(9)).toBeCloseTo(190);
    expect(f(10)).toBeCloseTo(110 + (170 * 9) / 17);
    expect(f(11)).toBeCloseTo(210);
    expect(f(14)).toBeCloseTo(240);
    expect(f(18)).toBe(280);
    expect(f(19)).toBeCloseTo(290);
    expect(f(20)).toBeCloseTo(300);
    expect(f(25)).toBeCloseTo(300);
    expect(f(0)).toBe(110);
    expect(f(-3)).toBe(110);
  });
  it('byLevelBreakpoints: per level from the breakpoint on, one-step additions, clamped to 1..20', () => {
    const bs = [{ level: 9, perLevel: 15 }];
    const f = (l: number): number => byLevelBreakpoints(165, bs, l);
    expect([1, 8, 9, 10, 11, 14, 18, 19, 20].map(f)).toEqual([165, 165, 180, 195, 210, 255, 315, 330, 345]);
    expect(f(0)).toBe(165);
    expect(f(30)).toBe(345);
    const steps = [{ level: 11, additional: 1 }, { level: 14, additional: 1 }];
    expect([1, 10, 11, 13, 14, 20].map((l) => byLevelBreakpoints(6, steps, l))).toEqual([6, 6, 7, 7, 8, 8]);
    expect(byLevelBreakpoints(10, [{ level: 5, perLevel: 2, additional: 100 }], 6)).toBe(10 + 4 + 100);
    expect(byLevelBreakpoints(10, [], 12)).toBe(10);
  });
  it('Terminus Light breakpoints', () => {
    expect([1, 8, 9, 10, 11, 13, 14, 18, 19, 20].map(terminusLightPerStack)).toEqual([6, 6, 6, 6, 7, 7, 8, 8, 8, 8]);
  });
});

describe('permanent effects', () => {
  it('flat regen and haste are parsed and go into the items column', () => {
    const r = calculateBuild(testChampion, 1, [real('1054', { hp: 110 }), real('3161', { attackDamage: 45 }), real('3158', { moveSpeed: 45 }), real('3073')]);
    expect(r.items.hpRegen).toBe(4);
    expect(r.total.hpRegen).toBeCloseTo(5 + 4);
    expect(r.items.basicAbilityHaste).toBe(25);
    expect(r.items.summonerSpellHaste).toBe(10);
    expect(r.items.ultimateAbilityHaste).toBe(30);
    expect(r.total.abilityHaste).toBe(0);
    expect(line(r, '1054:regen')).toMatchObject({ kind: 'permanent', source: 'datadragon', enabled: true });
  });

  it("Doran's Ring mana per second becomes per 5 seconds", () => {
    expect(calculateBuild(testChampion, 1, [real('1056')]).items.manaRegen).toBe(5);
  });

  it("Sterak's uses 50% of BASE AD (wiki value) and lists a shield", () => {
    const r = calculateBuild(testChampion, 1, [real('3053', { hp: 400 })]);
    expect(r.items.attackDamage).toBeCloseTo(30);
    expect(line(r, '3053:claws')?.source).toBe('wiki');
  });

  it('same item twice counts once for effects', () => {
    const one = calculateBuild(testChampion, 1, [real('3053')]);
    const two = calculateBuild(testChampion, 1, [real('3053'), real('3053')]);
    expect(two.items.attackDamage).toBeCloseTo(one.items.attackDamage);
    expect(two.itemEffects.filter((l) => l.id === '3053:claws')).toHaveLength(1);
    expect(two.shields).toHaveLength(1);
  });

  it("Overlord's AD and Riftmaker AP use bonus health", () => {
    const r = calculateBuild(testChampion, 1, [real('2501', { hp: 550, attackDamage: 40 }), real('4633', { hp: 350, abilityPower: 70 })]);
    expect(r.items.attackDamage).toBeCloseTo(40 + 0.025 * 900);
    expect(r.items.abilityPower).toBeCloseTo(70 + 0.02 * 900);
  });

  it('Endless Hunger: ability haste from bonus AD after the other passives (melee 13%, ranged 10%)', () => {
    const items = [real('2517', { attackDamage: 65 }), real('3053', { hp: 400 })];
    const melee = calculateBuild(testChampion, 1, items);
    // bonus AD = 65 + Sterak's 30
    expect(melee.items.abilityHaste).toBeCloseTo(5 + 0.13 * 95);
    expect(calculateBuild(ranged, 1, items).items.abilityHaste).toBeCloseTo(5 + 0.1 * 95);
    expect(line(melee, '2517:famine')?.source).toBe('wiki');
  });

  it('Manamune (2% max mana), Archangel (1% bonus mana), Winter\'s (15% bonus mana), Circlet (HSP per 100 bonus mana)', () => {
    const mana = calculateBuild(testChampion, 1, [real('3004', { mana: 500, attackDamage: 35 })]);
    expect(mana.items.attackDamage).toBeCloseTo(35 + 0.02 * 800);
    const arch = calculateBuild(testChampion, 1, [real('3003', { mana: 600, abilityPower: 70 })]);
    expect(arch.items.abilityPower).toBeCloseTo(70 + 6);
    expect(line(arch, '3003:awe')?.source).toBe('datadragon');
    const win = calculateBuild(testChampion, 1, [real('3119', { mana: 500, hp: 550 })]);
    expect(win.items.hp).toBeCloseTo(550 + 75);
    const circ = calculateBuild(testChampion, 1, [real('2526', { mana: 300, healShieldPower: 0.08 })]);
    expect(circ.items.healShieldPower).toBeCloseTo(0.08 + 0.015);
  });

  it('transformed tear items: Muramana 2% max mana (parsed), Seraph 2% bonus mana, Fimbulwinter 15% bonus mana, Diadem HSP', () => {
    const mu = calculateBuild(testChampion, 1, [real('3042', { mana: 1000, attackDamage: 35 })]);
    expect(mu.items.attackDamage).toBeCloseTo(35 + 0.02 * (testChampion.stats.base.mana + 1000));
    expect(line(mu, '3042:awe')?.source).toBe('datadragon');
    expect(fx.parseMuramanaAwe(desc('3042'))).toBeCloseTo(0.02);
    const sera = calculateBuild(testChampion, 1, [real('3040', { mana: 1000, abilityPower: 70 })]);
    expect(sera.items.abilityPower).toBeCloseTo(70 + 0.02 * 1000);
    expect(line(sera, '3040:awe')?.source).toBe('wiki');
    const fim = calculateBuild(testChampion, 1, [real('3121', { mana: 1000, hp: 550 })]);
    expect(fim.items.hp).toBeCloseTo(550 + 0.15 * 1000);
    const dia = calculateBuild(testChampion, 1, [real('2530', { mana: 1000, hp: 200, healShieldPower: 0.08 })]);
    expect(dia.items.healShieldPower).toBeCloseTo(0.08 + 0.005 * 10);
  });

  it('Seraph Lifeline shield is 18% of maximum mana; Fimbulwinter Everlasting is 100 + 4.5% mana, +80% with a crowd (off by default)', () => {
    const sera = calculateBuild(testChampion, 1, [real('3040', { mana: 1000, abilityPower: 70 })]);
    expect(sera.shields.find((s) => s.id === '3040:lifeline')!.raw).toBeCloseTo(0.18 * (testChampion.stats.base.mana + 1000));
    const fim = calculateBuild(testChampion, 1, [real('3121', { mana: 1000, hp: 550 })]);
    const raw = 100 + 0.045 * (testChampion.stats.base.mana + 1000);
    expect(fim.shields.find((s) => s.id === '3121:everlasting')!.raw).toBeCloseTo(raw);
    expect(fim.shields.find((s) => s.id === '3121:everlastingCrowd')).toBeUndefined();
    expect(fx.parseEverlastingCrowdBonus(desc('3121'))).toBeCloseTo(0.8);
    const on = calculateBuild(testChampion, 1, [real('3121', { mana: 1000, hp: 550 })], undefined, undefined, undefined, { sliders: {}, enabled: { '3121:everlastingCrowd': true } });
    expect(on.shields.find((s) => s.id === '3121:everlastingCrowd')!.raw).toBeCloseTo(0.8 * raw);
  });

  it('transformed items have no Manaflow slider', () => {
    for (const id of ['3042', '3040', '3121', '2530']) expect(fx.MANAFLOW_ITEMS).not.toContain(id);
  });

  it('Manaflow slider adds max mana and feeds the mana based passives', () => {
    const items = [real('3003', { mana: 600, abilityPower: 70 })];
    const r = calculateBuild(testChampion, 1, items, undefined, undefined, undefined, { sliders: { 'manaflow:3003': 360 }, enabled: {} });
    expect(r.items.mana).toBe(600 + 360);
    expect(r.items.abilityPower).toBeCloseTo(70 + 0.01 * 960);
    const over = calculateBuild(testChampion, 1, items, undefined, undefined, undefined, { sliders: { 'manaflow:3003': 9999 }, enabled: {} });
    expect(over.items.mana).toBe(600 + 360);
  });

  it("Warmog's takes 12% of item-stat health only (not Winter's passive health)", () => {
    const items = [real('3083', { hp: 1000 }), real('3119', { hp: 550, mana: 500 }), makeItem('Other', 500, { hp: 450 })];
    const r = calculateBuild(testChampion, 1, items);
    // item health 2000 -> 240; Winter's passive 75 is not counted
    expect(r.items.hp).toBeCloseTo(2000 + 75 + 240);
  });

  it('Rod of Ages stacks and Heartsteel procs', () => {
    const rod = calculateBuild(testChampion, 1, [real('6657', { hp: 350 })], undefined, undefined, undefined, { sliders: { rodOfAges: 10 }, enabled: {} });
    expect(rod.items.hp).toBeCloseTo(350 + 100);
    expect(rod.items.mana).toBe(300);
    expect(rod.items.abilityPower).toBeCloseTo(30);
    const heart = calculateBuild(testChampion, 1, [real('3084', { hp: 900 })], undefined, undefined, undefined, { sliders: { heartsteel: 2 }, enabled: {} });
    const h1 = 1500 + 0.1 * (70 + 0.06 * 1500);
    const h2 = h1 + 0.1 * (70 + 0.06 * h1);
    expect(heart.total.hp).toBeCloseTo(h2);
    expect(line(heart, '3084:consumption')?.approx).toBe(true);
  });

  it('Yun Tal crit: melee 0.4%, ranged 0.2% per stack, capped at 25%', () => {
    const inp = (n: number) => ({ sliders: { yunTal: n }, enabled: {} });
    const y = [real('3032', { attackDamage: 50 })];
    expect(calculateBuild(testChampion, 1, y, undefined, undefined, undefined, inp(40)).total.critChance).toBeCloseTo(0.16);
    expect(calculateBuild(ranged, 1, y, undefined, undefined, undefined, inp(40)).total.critChance).toBeCloseTo(0.08);
    expect(calculateBuild(testChampion, 1, y, undefined, undefined, undefined, inp(9999)).total.critChance).toBeCloseTo(0.25);
    const sl = itemEffectSliders(y, ranged).find((s) => s.id === 'yunTal');
    expect(sl).toMatchObject({ min: 0, max: 125, default: 0 });
  });

  it('Dawncore is pro-rated by bonus base mana regen', () => {
    const r = calculateBuild(testChampion, 1, [real('6621', { baseManaRegenPercent: 1, abilityPower: 45 })]);
    expect(r.items.healShieldPower).toBeCloseTo(0.02);
    expect(r.items.abilityPower).toBeCloseTo(45 + 15);
    const half = calculateBuild(testChampion, 1, [real('6621', { baseManaRegenPercent: 0.5 })]);
    expect(half.items.abilityPower).toBeCloseTo(7.5);
  });

  it('Spirit Visage is an incoming modifier extra', () => {
    const r = calculateBuild(testChampion, 1, [real('3065', { hp: 400 })]);
    expect(r.extras.incomingHealShieldAmp).toBeCloseTo(0.25);
  });

  it('wiki fallback when the Data Dragon text has no number', () => {
    const r = calculateBuild(testChampion, 1, [real('3003', { mana: 600, abilityPower: 70 }, 'Awe Gain Ability Power.')]);
    expect(r.items.abilityPower).toBeCloseTo(76);
    expect(line(r, '3003:awe')?.source).toBe('wiki');
  });
});

describe('order of computation', () => {
  it("Rabadon's is applied last: after Riftmaker, Archangel, role-independent and includes Swiftmarch AP", () => {
    const items = [real('3089', { abilityPower: 130 }), real('4633', { hp: 350, abilityPower: 70 }), real('3003', { mana: 600, abilityPower: 70 })];
    const r = calculateBuild(mage, 1, items);
    const pre = 130 + 70 + 70 + 0.02 * 350 + 0.01 * 600;
    expect(r.total.abilityPower).toBeCloseTo(pre * 1.3);
    expect(r.items.abilityPower).toBeCloseTo(pre * 1.3);
  });

  it('Rabadon multiplies the Mid role bonus too', () => {
    const items = [real('3089', { abilityPower: 100 })];
    const plain = calculateBuild(mage, 1, items, undefined, undefined, { role: 'mid', midBonusPercent: null, inJungle: false });
    expect(plain.total.abilityPower).toBeCloseTo(130);
    const mid = calculateBuild(mage, 1, items, undefined, undefined, { role: 'mid', midBonusPercent: 0.1, inJungle: false });
    expect(mid.role.abilityPower).toBeGreaterThan(0);
    expect(mid.total.abilityPower).toBeCloseTo((100 + mid.role.abilityPower) * 1.3);
  });

  it('Swiftmarch: adaptive force from the final move speed (soft-capped), then Rabadon', () => {
    const swift = real('3170', { moveSpeed: 65 });
    const ap = calculateBuild(mage, 1, [swift, real('3089', { abilityPower: 100 })]);
    expect(ap.total.moveSpeed).toBeCloseTo(405);
    const af = 405 * 0.05;
    expect(ap.items.abilityPower).toBeCloseTo((100 + af) * 1.3);
    const ad = calculateBuild(testChampion, 1, [swift, makeItem('AD', 1000, { attackDamage: 50 })]);
    expect(ad.items.attackDamage).toBeCloseTo(50 + af * 0.6);
    const capped = calculateBuild(testChampion, 1, [swift, makeItem('Fast', 1000, { moveSpeed: 200 })]);
    expect(capped.total.moveSpeed).toBeCloseTo(475 + (605 - 490) * 0.5);
    expect(capped.items.attackDamage).toBeCloseTo(capped.total.moveSpeed * 0.05 * 0.6);
  });

  it("Overlord's Retribution (situational) sees Sterak's AD and Hunger sees both", () => {
    const items = [real('2501', { hp: 550, attackDamage: 40 }), real('3053', { hp: 400 }), real('2517', { attackDamage: 65 })];
    const r = calculateBuild(testChampion, 1, items);
    const ad0 = 60 + 105 + 0.025 * 950 + 30;
    expect(r.total.attackDamage).toBeCloseTo(ad0);
    expect(r.situationalTotal.attackDamage).toBeCloseTo(ad0 * 1.1);
    expect(r.situational.attackDamage).toBeCloseTo(ad0 * 0.1);
    // Hunger: bonus AD = 105 + Overlord's 23.75 + Sterak's 30 (+ Retribution in the situational pass)
    expect(r.total.abilityHaste).toBeCloseTo(5 + 0.13 * (ad0 - 60));
    expect(r.situationalTotal.abilityHaste).toBeCloseTo(5 + 0.13 * (ad0 * 1.1 - 60));
  });
});

describe('situational column', () => {
  it('Maw omnivamp is only in the situational total and checkbox toggles it', () => {
    const maw = [real('3156', { attackDamage: 60, magicResist: 40 })];
    const on = calculateBuild(testChampion, 1, maw);
    expect(on.total.omnivamp).toBe(0);
    expect(on.situational.omnivamp).toBeCloseTo(0.1);
    expect(on.situationalTotal.omnivamp).toBeCloseTo(0.1);
    const off = calculateBuild(testChampion, 1, maw, undefined, undefined, undefined, { sliders: {}, enabled: { '3156:lifeline': false } });
    expect(off.situational.omnivamp).toBe(0);
    expect(off.shields).toHaveLength(0);
    expect(line(off, '3156:lifeline')?.enabled).toBe(false);
  });

  it('percent effects see the situational stats: Rabadon applies to Staff of Flowing Water AP', () => {
    const r = calculateBuild(mage, 1, [real('3089', { abilityPower: 100 }), real('6616', { abilityPower: 35 })]);
    expect(r.total.abilityPower).toBeCloseTo(135 * 1.3);
    expect(r.situationalTotal.abilityPower).toBeCloseTo(175 * 1.3);
    expect(r.situational.abilityPower).toBeCloseTo(40 * 1.3);
  });

  it('attack speed: situational attack speed uses the situational bonus', () => {
    const r = calculateBuild(testChampion, 1, [real('3124', { bonusAttackSpeed: 0.25, attackDamage: 30 })]);
    expect(r.attackSpeed).toBeCloseTo(0.7 * 1.25);
    expect(r.situationalAttackSpeed).toBeCloseTo(0.7 * (1.25 + 0.32));
  });

  it('Blackfire slider, Immortal Path defaults, Terminus, Jak\'Sho', () => {
    const bf = [real('2503', { abilityPower: 80 })];
    expect(itemEffectSliders(bf, mage)[0]).toMatchObject({ id: 'blackfire', min: 1, max: 5, default: 1 });
    expect(calculateBuild(mage, 1, bf).situationalTotal.abilityPower).toBeCloseTo(80 * 1.04);
    const five = calculateBuild(mage, 1, bf, undefined, undefined, undefined, { sliders: { blackfire: 5 }, enabled: {} });
    expect(five.situationalTotal.abilityPower).toBeCloseTo(80 * 1.2);

    const ip = calculateBuild(testChampion, 1, [real('3168', { moveSpeed: 45 })]);
    expect(line(ip, '3168:below')?.enabled).toBe(false);
    expect(ip.situationalExtras.damageAmp).toBeCloseTo(0.04);
    expect(ip.situationalExtras.incomingHealShieldAmp).toBe(0);
    const below = calculateBuild(testChampion, 1, [real('3168')], undefined, undefined, undefined, { sliders: {}, enabled: { '3168:below': true } });
    expect(below.situationalExtras.incomingHealShieldAmp).toBeCloseTo(0.12);

    const term = calculateBuild(testChampion, 18, [real('3302', { attackDamage: 30 })]);
    expect(term.situational.armor).toBe(24);
    expect(term.situational.magicResist).toBe(24);
    expect(term.situational.armorPenPercent).toBeCloseTo(0.3);

    const jak = calculateBuild(testChampion, 1, [real('6665', { armor: 45, magicResist: 45 })]);
    expect(jak.situational.armor).toBeCloseTo(13.5);
  });

  it('level-scaled values follow the game curve (exact up to level 18)', () => {
    const r = calculateBuild(testChampion, 1, [real('2525', { hp: 600 })]);
    expect(line(r, '2525:lifeline')).toMatchObject({ approx: false, source: 'wiki' });
    expect(r.situational.hp).toBeCloseTo(100);
    expect(calculateBuild(testChampion, 9, [real('2525', { hp: 600 })]).situational.hp).toBeCloseTo(100 + (200 * 8) / 17);
    expect(calculateBuild(testChampion, 18, [real('2525', { hp: 600 })]).situational.hp).toBeCloseTo(300);
  });

  it('melee / ranged constants', () => {
    const v = [real('6699', { attackDamage: 55 })];
    expect(calculateBuild(testChampion, 1, v).situational.lethality).toBe(15);
    expect(calculateBuild(ranged, 1, v).situational.lethality).toBe(12);
  });
});

describe('shields', () => {
  const allOn = (items: Item[], champ: Champion = testChampion, level = 1) => calculateBuild(champ, level, items);

  it('Maw: 200 + 150% bonus AD, scaled by HSP, Spirit Visage and Actualizer (multiplicatively)', () => {
    const items = [
      real('3156', { attackDamage: 60, magicResist: 40 }),
      real('3065', { hp: 400 }),
      real('2522', { abilityPower: 90, mana: 300 }),
      makeItem('Idol', 800, { healShieldPower: 0.1 }),
    ];
    const r = allOn(items);
    const raw = 200 + 1.5 * 60;
    const actualizer = 0.15 + 0.005 * 3; // 300 bonus mana
    const maw = r.shields.find((s) => s.id === '3156:lifeline')!;
    expect(maw.type).toBe('magic');
    expect(maw.raw).toBeCloseTo(raw);
    expect(maw.final).toBeCloseTo(raw * 1.1 * (1 + actualizer) * 1.25);
    expect(r.situationalExtras.healShieldAmp).toBeCloseTo(actualizer);
    expect(r.situationalExtras.abilityDamageAmp).toBeCloseTo(actualizer);
    expect(r.situationalExtras.basicCooldownProgression).toBeCloseTo(0.3);
    expect(r.extras.healShieldAmp).toBe(0);
    expect(r.extras.incomingHealShieldAmp).toBeCloseTo(0.25);
  });

  it('shield raw values use the situational total stats (Maw sees situational AD)', () => {
    const r = allOn([real('3156', { attackDamage: 60 }), real('2140')]);
    // Elixir of Wrath +30 AD is situational
    expect(r.shields.find((s) => s.id === '3156:lifeline')!.raw).toBeCloseTo(200 + 1.5 * 90);
  });

  it('Bloodthirster is not scaled by HSP or modifiers and grows with level', () => {
    const items = [real('3072', { attackDamage: 80 }), real('3065', { hp: 400 }), makeItem('Idol', 800, { healShieldPower: 0.3 })];
    const lo = allOn(items).shields.find((s) => s.id === '3072:ichorshield')!;
    expect(lo.scaled).toBe(false);
    expect(lo.final).toBe(165);
    expect(allOn(items, testChampion, 9).shields.find((s) => s.id === '3072:ichorshield')!.final).toBeCloseTo(180);
    expect(allOn(items, testChampion, 18).shields.find((s) => s.id === '3072:ichorshield')!.final).toBeCloseTo(315);
  });

  it('melee vs ranged shields and flat/level based types', () => {
    const hex = [real('3155', { attackDamage: 25, magicResist: 25 })];
    expect(allOn(hex).shields[0]).toMatchObject({ type: 'magic', raw: 110 });
    expect(allOn(hex, ranged).shields[0].raw).toBeCloseTo(82.5);
    expect(allOn(hex, testChampion, 9).shields[0].raw).toBeCloseTo(190);
    expect(allOn(hex, testChampion, 18).shields[0].raw).toBeCloseTo(280);
    expect(allOn(hex, ranged, 18).shields[0].raw).toBeCloseTo(210);
    expect(allOn(hex, ranged, 9).shields[0].raw).toBeCloseTo(142.5);
    const bow = [real('6673', { attackDamage: 55 })];
    expect(allOn(bow, testChampion, 9).shields[0].raw).toBeCloseTo(430);
    expect(allOn(bow, ranged, 1).shields[0].raw).toBeCloseTo(320);
    expect(allOn(bow, ranged, 9).shields[0].raw).toBeCloseTo(344);
    expect(allOn(bow, ranged, 18).shields[0].raw).toBeCloseTo(560);
    expect(allOn([real('3190', { hp: 200 })], testChampion, 1).shields[0].raw).toBeCloseTo(290);
    expect(allOn([real('3190', { hp: 200 })], testChampion, 9).shields[0].raw).toBeCloseTo(297);
    expect(allOn([real('6673', { attackDamage: 55 })], testChampion, 18).shields[0]).toMatchObject({ type: 'all', raw: 700 });
    expect(allOn([real('3190', { hp: 200 })], testChampion, 18).shields[0].raw).toBeCloseTo(360);
    expect(allOn([real('2504', { hp: 400 })]).shields[0].raw).toBeCloseTo(0.15 * 1000);
    expect(allOn([real('3173')]).shields[0]).toMatchObject({ type: 'magic', raw: 90 });
    expect(allOn([real('3173')], testChampion, 9).shields[0]).toMatchObject({ raw: 100 });
    expect(allOn([real('3173')], testChampion, 18).shields[0]).toMatchObject({ raw: 190 });
    expect(allOn([real('3174', { hp: 100 })]).shields[0]).toMatchObject({ type: 'physical', raw: 98 });
    expect(allOn([real('6692', { attackDamage: 60 })]).shields[0].raw).toBeCloseTo(150 + 0.4 * 60);
    expect(allOn([real('3053', { hp: 400 })]).shields.find((s) => s.id === '3053:lifeline')!.raw).toBeCloseTo(0.6 * 400);
  });

  it('Immortal Path below half health raises shields only when enabled', () => {
    const items = [real('3168'), real('6673', { attackDamage: 55 })];
    const off = calculateBuild(testChampion, 1, items).shields[0].final;
    const on = calculateBuild(testChampion, 1, items, undefined, undefined, undefined, { sliders: {}, enabled: { '3168:below': true } }).shields[0].final;
    expect(on / off).toBeCloseTo(1.12);
  });

  it('effective HP with shields: all + matching type only', () => {
    const items = [real('3155', { attackDamage: 25, magicResist: 25 }), real('6673', { attackDamage: 55 })];
    const r = calculateBuild(testChampion, 1, items);
    const total = r.situationalTotal;
    expect(r.situationalDerived.ehpPhysical).toBeCloseTo(600 / damageMultiplier(30));
    // physical: only the Shieldbow shield (all, 400 melee); magic: Hexdrinker 110 + Shieldbow 400
    expect(r.situationalDerived.ehpPhysicalWithShields).toBeCloseTo((total.hp + 400) / damageMultiplier(total.armor));
    expect(r.situationalDerived.ehpMagicWithShields).toBeCloseTo((total.hp + 510) / damageMultiplier(total.magicResist));
    expect(r.shields).toHaveLength(2);
  });
});

describe('cooldown metrics', () => {
  it('basic, ultimate and summoner reductions with the new haste stats', () => {
    const r = calculateBuild(testChampion, 1, [real('3161', { attackDamage: 45 }), real('3073'), real('3158', { abilityHaste: 10 })]);
    expect(r.derived.basicCooldownReduction).toBeCloseTo(1 - 100 / (100 + 10 + 25));
    expect(r.derived.ultimateCooldownReduction).toBeCloseTo(1 - 100 / (100 + 10 + 30));
    expect(r.derived.summonerCooldownReduction).toBeCloseTo(1 - 100 / 110);
  });

  it('Actualizer speeds up basic cooldowns only in the situational metrics', () => {
    const r = calculateBuild(testChampion, 1, [real('2522', { abilityHaste: 10, mana: 300, abilityPower: 90 })]);
    expect(r.derived.basicCooldownReduction).toBeCloseTo(1 - 100 / 110);
    expect(r.situationalDerived.basicCooldownReduction).toBeCloseTo(1 - 100 / 110 / 1.3);
    expect(r.situationalDerived.ultimateCooldownReduction).toBeCloseTo(1 - 100 / 110);
  });

  it('Staff of Flowing Water haste is situational', () => {
    const r = calculateBuild(testChampion, 1, [real('6616', { abilityHaste: 10 })]);
    expect(r.situational.abilityHaste).toBe(15);
    expect(r.situationalDerived.basicCooldownReduction).toBeGreaterThan(r.derived.basicCooldownReduction);
  });
});

describe('inputs and sliders', () => {
  it('omitting the argument equals the empty inputs', () => {
    const items = [real('3003', { mana: 600, abilityPower: 70 }), real('3156', { attackDamage: 60 })];
    expect(calculateBuild(mage, 5, items)).toEqual(calculateBuild(mage, 5, items, undefined, undefined, undefined, emptyItemEffectInputs()));
  });

  it('builds without passive items are unchanged', () => {
    const r = calculateBuild(testChampion, 11, [makeItem('Plain', 800, { armor: 40, hp: 200 })]);
    expect(r.items.armor).toBe(40);
    expect(r.itemEffects).toEqual([]);
    expect(r.shields).toEqual([]);
    for (const k of Object.keys(r.situational) as (keyof StatBlock)[]) expect(r.situational[k]).toBe(0);
    expect(r.situationalTotal).toEqual(r.total);
  });

  it('lists sliders only for items that need them, with sanitised values', () => {
    const items = [real('3070', { mana: 240 }), real('6657'), real('3084'), real('3053')];
    const ids = itemEffectSliders(items, testChampion).map((s) => s.id);
    expect(ids).toEqual(['manaflow:3070', 'rodOfAges', 'heartsteel']);
    expect(itemEffectSliders([], testChampion)).toEqual([]);
    const r = calculateBuild(testChampion, 1, [real('6657')], undefined, undefined, undefined, { sliders: { rodOfAges: -4 }, enabled: {} });
    expect(r.items.hp).toBe(0);
    const nan = calculateBuild(testChampion, 1, [real('6657')], undefined, undefined, undefined, { sliders: { rodOfAges: NaN }, enabled: {} });
    expect(nan.items.hp).toBe(0);
  });
});

describe('slider helpers and situational deltas', () => {
  const slider = { id: 's', label: 's', itemName: 'i', min: 1, max: 5, default: 1 };
  it('clampSlider floors, clamps and falls back to the default', () => {
    expect(clampSlider(slider, 3.9)).toBe(3);
    expect(clampSlider(slider, -2)).toBe(1);
    expect(clampSlider(slider, 99)).toBe(5);
    expect(clampSlider(slider, NaN)).toBe(1);
  });
  it('sliderValue reads inputs with defaults', () => {
    expect(sliderValue({ sliders: {}, enabled: {} }, slider)).toBe(1);
    expect(sliderValue({ sliders: { s: 4 }, enabled: {} }, slider)).toBe(4);
    expect(sliderValue({ sliders: { s: 40 }, enabled: {} }, slider)).toBe(5);
  });
  it('differs ignores float noise', () => {
    expect(differs(1, 1 + 1e-12)).toBe(false);
    expect(differs(1, 1.01)).toBe(true);
  });
  it('situationalAttackSpeedDelta is situational minus normal', () => {
    const r = calculateBuild(testChampion, 1, [real('3124', { bonusAttackSpeed: 0.25, attackDamage: 30 })]);
    expect(r.situationalAttackSpeedDelta).toBeCloseTo(0.7 * 0.32);
    expect(calculateBuild(testChampion, 1, []).situationalAttackSpeedDelta).toBe(0);
  });
  it('Actualizer alone changes only the situational cooldown, not the stat diff', () => {
    const r = calculateBuild(testChampion, 1, [real('2522', { abilityHaste: 10 })]);
    expect(differs(r.derived.basicCooldownReduction, r.situationalDerived.basicCooldownReduction)).toBe(true);
    expect(r.situational.abilityHaste).toBe(0);
  });
});

describe('Revitalize low-health shield factor', () => {
  const extras = { ...fx.emptyExtras(), healShieldAmp: 0.1, lowHealthHealShieldAmp: 0.1 };
  it('applies only to scaled lowHealth shields', () => {
    expect(fx.shieldFinal(100, 0.2, extras, true, true)).toBeCloseTo(100 * 1.2 * 1.1 * 1.1);
    expect(fx.shieldFinal(100, 0.2, extras, true, false)).toBeCloseTo(100 * 1.2 * 1.1);
    expect(fx.shieldFinal(100, 0.2, extras, false, true)).toBe(100);
  });
  it('Lifeline shields are flagged lowHealth, others are not', () => {
    const items = ['3156', '3053', '3155', '6673', '3040', '3072', '6692', '2504', '3190'].map((id) => real(id, { hp: 400, mana: 1000 }));
    const r = calculateBuild(testChampion, 11, items);
    const flagged = r.shields.filter((s) => s.lowHealth).map((s) => s.id).sort();
    expect(flagged).toEqual(['3040:lifeline', '3053:lifeline', '3155:lifeline', '3156:lifeline', '6673:lifeline']);
    expect(r.shields.some((s) => !s.lowHealth)).toBe(true);
  });
});

describe('itemOnlyPassiveStats', () => {
  const p = (id: string) => fx.itemOnlyPassiveStats({ id, description: desc(id) });
  it("Doran's Ring: 1 mana per second -> 5 per 5s", () => {
    expect(p('1056').stats.manaRegen).toBe(5);
    expect(p('1054').stats.hpRegen).toBe(4);
  });
  it('basic haste item', () => {
    const r = p('3161');
    expect(r.stats.basicAbilityHaste).toBe(25);
    expect(r.stacked.basicAbilityHaste).toBe(0);
  });
  it('Tear: Manaflow max mana, stacked', () => {
    const r = p('3070');
    expect(r.stats.mana).toBe(360);
    expect(r.stacked.mana).toBe(360);
  });
  it('Rod of Ages: max stacks x per-stack, stacked', () => {
    const r = p('6657');
    expect(r.stats.hp).toBe(100);
    expect(r.stats.mana).toBe(300);
    expect(r.stats.abilityPower).toBe(30);
    expect(r.stacked.abilityPower).toBe(30);
  });
  it('item without permanent item-only passives has none', () => {
    const r = p('3089');
    expect(Object.values(r.stats).every((v) => v === 0)).toBe(true);
  });
});
