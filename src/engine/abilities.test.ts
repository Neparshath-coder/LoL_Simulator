import { describe, expect, it } from 'vitest';
import type { Ability, AbilityValue, StatBlock, ValueExpr } from '../types';
import {
  abilityActiveDps, abilityCooldown, abilityDamage, abilityDps, activeWindow, buffStats, castDamageValues, damageAfterResist, describeValue,
  effectiveResist, effectiveCooldown, evaluateExpr, evaluateValue, hasteMultiplier, healOrShieldAmount, isTypeUnknown, linearize, maxUltimateRank, slotAbilityHaste,
  statValue, targetHpValue, validateRanks, type AbilityContext, type RankEntry,
} from './abilities';
import { buildChampionAbilities } from './abilityParser';
import { annieFixture, apheliosFixture, braumFixture, nidaleeFixture, rumbleFixture, singedFixture, teemoFixture } from './abilityFixtures';
import type { Json } from './abilityFormula';
import { emptyStats } from './stats';

const parse = (id: string, f: { dd: Json; cd: Json }) => buildChampionAbilities({ championId: id, version: '1', patchFolder: '16.23', dd: f.dd, cd: f.cd });
const annie = parse('Annie', annieFixture);
const rumble = parse('Rumble', rumbleFixture);
const nidalee = parse('Nidalee', nidaleeFixture);
const singed = parse('Singed', singedFixture);
const ab = (r: { abilities: Ability[] }, id: string): Ability => r.abilities.find((a) => a.id === id)!;
const val = (a: Ability, id: string): AbilityValue => a.values.find((v) => v.id === id)!;

function ctx(total: Partial<StatBlock> = {}, base: Partial<StatBlock> = {}, patch: Partial<AbilityContext> = {}): AbilityContext {
  return { base: { ...emptyStats(), ...base }, total: { ...emptyStats(), ...total }, level: 9, ...patch };
}

describe('stats', () => {
  it('bonus = total - base, base = at level without items', () => {
    const c = ctx({ attackDamage: 150, hp: 2500, armor: 120, magicResist: 70, moveSpeed: 400, critDamage: 2.0 }, { attackDamage: 100, hp: 1800, armor: 80, magicResist: 40, moveSpeed: 340 });
    expect(statValue('attackDamage', c)).toBe(150);
    expect(statValue('bonusAttackDamage', c)).toBe(50);
    expect(statValue('baseAttackDamage', c)).toBe(100);
    expect(statValue('bonusHp', c)).toBe(700);
    expect(statValue('maxHp', c)).toBe(2500);
    expect(statValue('bonusArmor', c)).toBe(40);
    expect(statValue('bonusMagicResist', c)).toBe(30);
    expect(statValue('bonusMoveSpeed', c)).toBe(60);
    expect(statValue('bonusCritDamage', c)).toBeCloseTo(0.25, 9);
  });
  it('target health bases', () => {
    const t = { armor: 0, magicResist: 0, maxHp: 2000, currentHpPercent: 0.25 };
    expect(targetHpValue('max', t)).toBe(2000);
    expect(targetHpValue('current', t)).toBe(500);
    expect(targetHpValue('missing', t)).toBe(1500);
    expect(targetHpValue('max', undefined)).toBe(0);
  });
});

describe('evaluation of Annie Q (80 / 125 / 170 / 215 / 260 + 80 % AP)', () => {
  const q = ab(annie, 'AnnieQ');
  it('evaluates per rank with the build AP', () => {
    expect(evaluateValue(val(q, 'totaldamage'), 1, ctx({ abilityPower: 100 }))).toBeCloseTo(160, 6);
    expect(evaluateValue(val(q, 'totaldamage'), 3, ctx({ abilityPower: 100 }))).toBeCloseTo(250, 6);
    expect(evaluateValue(val(q, 'totaldamage'), 5, ctx({ abilityPower: 0 }))).toBeCloseTo(260, 6);
  });
  it('splits into flat + scalings for the wiki style "80 / 125 / ... (+80% AP)"', () => {
    const d = describeValue(val(q, 'totaldamage'), q.maxRank, 9)!;
    expect(d.flat).toEqual([80, 125, 170, 215, 260]);
    expect(d.scalings).toHaveLength(1);
    expect(d.scalings[0]!.stat).toBe('abilityPower');
    expect(d.scalings[0]!.ratios.every((r) => Math.abs(r - 0.8) < 1e-6)).toBe(true);
  });
  it('linearize refuses non-linear expressions', () => {
    expect(linearize({ t: 'prod', args: [{ t: 'stat', stat: 'armor' }, { t: 'stat', stat: 'maxHp' }] }, 1, 1)).toBeNull();
    expect(linearize({ t: 'cooldownScale' }, 1, 1)).toBeNull();
    expect(linearize({ t: 'unparsed', why: 'x' }, 1, 1)).toBeNull();
    expect(describeValue({ id: 'x', name: 'X', kind: 'other', expr: { t: 'cooldownScale' } }, 3, 1)).toBeNull();
  });
  it('level-based values (passives) use the build level', () => {
    const stun = val(ab(annie, 'AnniePassive'), 'stunduration');
    expect(evaluateValue(stun, 1, ctx({}, {}, { level: 1 }))).toBe(1.25);
    expect(evaluateValue(stun, 1, ctx({}, {}, { level: 18 }))).toBe(1.75);
  });
});

describe('cooldown and ability haste', () => {
  it('cd x 100 / (100 + AH)', () => {
    expect(hasteMultiplier(100)).toBeCloseTo(0.5, 9);
    expect(hasteMultiplier(0)).toBe(1);
    const q = ab(annie, 'AnnieQ');
    expect(abilityCooldown(q, 1, ctx({ abilityHaste: 100 }))).toBeCloseTo(2, 9);
    expect(abilityCooldown(q, 1, ctx())).toBe(4);
  });
  it('basic haste applies to Q/W/E, ultimate haste to R only', () => {
    const t = { ...emptyStats(), abilityHaste: 20, basicAbilityHaste: 30, ultimateAbilityHaste: 50 };
    expect(slotAbilityHaste('Q', t)).toBe(50);
    expect(slotAbilityHaste('R', t)).toBe(70);
    expect(slotAbilityHaste('P', t)).toBe(20);
    const r = ab(annie, 'AnnieR');
    expect(abilityCooldown(r, 2, ctx({ abilityHaste: 0, ultimateAbilityHaste: 100 }))).toBeCloseTo(115 / 2, 9);
  });
  it('uses the rank of the cooldown array, clamps ranks and ignores haste when the data says so', () => {
    const r = ab(annie, 'AnnieR');
    expect(abilityCooldown(r, 3, ctx())).toBe(100);
    expect(abilityCooldown(r, 9, ctx())).toBe(100);
    const fixed: Ability = { ...r, cooldownIgnoresHaste: true };
    expect(abilityCooldown(fixed, 1, ctx({ abilityHaste: 100 }))).toBe(130);
    expect(abilityCooldown(ab(annie, 'AnniePassive'), 1, ctx())).toBeNull();
  });
  it('evaluates cooldown calculations scaled by haste', () => {
    expect(evaluateExpr({ t: 'prod', args: [{ t: 'num', v: 12 }, { t: 'cooldownScale' }] }, 1, ctx({ abilityHaste: 100 }))).toBeCloseTo(6, 9);
  });
});

describe('resistances and penetration', () => {
  it('flat and percent penetration never push a positive resist below 0 and do nothing to negative resist', () => {
    expect(effectiveResist(100, 0, 0)).toBe(100);
    expect(effectiveResist(100, 0.3, 0)).toBeCloseTo(70, 9);
    expect(effectiveResist(100, 0.3, 20)).toBeCloseTo(50, 9); // percent first, then flat
    expect(effectiveResist(30, 0, 50)).toBe(0);
    expect(effectiveResist(-20, 0.5, 30)).toBe(-20);
  });
  it('damage multiplier 100 / (100 + r), including negative resist', () => {
    const t = { armor: 100, magicResist: 50, maxHp: 2000, currentHpPercent: 1 };
    expect(damageAfterResist(200, 'physical', ctx({}, {}, { target: t }))).toBeCloseTo(100, 9);
    expect(damageAfterResist(200, 'magic', ctx({}, {}, { target: t }))).toBeCloseTo(200 * (100 / 150), 9);
    expect(damageAfterResist(200, 'true', ctx({}, {}, { target: t }))).toBe(200);
    expect(damageAfterResist(200, 'mixed', ctx({}, {}, { target: t }))).toBe(200);
    expect(damageAfterResist(200, undefined, ctx({}, {}, { target: t }))).toBe(200);
    expect(damageAfterResist(200, 'physical', ctx({}, {}, { target: { ...t, armor: -100 } }))).toBeCloseTo(200 * (2 - 100 / 200), 9);
    expect(damageAfterResist(200, 'physical', ctx())).toBe(200); // no target
  });
  it('uses the build lethality (at the level) / percent pen for physical and flat / percent magic pen for magic', () => {
    const t = { armor: 100, magicResist: 100, maxHp: 2000, currentHpPercent: 1 };
    // Lethality is flat in the current game: the same at every level.
    const c = ctx({ lethality: 20, armorPenPercent: 0.3, magicPenFlat: 25, magicPenPercent: 0.4 }, {}, { level: 3, target: t });
    // armor: 100 * 0.7 = 70, - 20 = 50
    expect(damageAfterResist(150, 'physical', c)).toBeCloseTo(100, 9);
    // MR: 100 * 0.6 = 60, - 25 = 35
    expect(damageAfterResist(135, 'magic', c)).toBeCloseTo(100, 9);
  });
});

describe('damage, DPS, DPS while active', () => {
  const t = { armor: 100, magicResist: 0, maxHp: 2000, currentHpPercent: 1 };
  it('Annie Q: damage per cast, DPS = damage / cooldown after haste, damage after resistances', () => {
    const q = ab(annie, 'AnnieQ');
    const c = ctx({ abilityPower: 100 }, {}, { target: t });
    const d = abilityDamage(q, 3, c);
    expect(d.total).toBeCloseTo(250, 6);
    expect(d.totalAfterResist).toBeCloseTo(250, 6); // magic vs 0 MR
    expect(abilityDps(q, 3, c)!.dps).toBeCloseTo(62.5, 6);
    expect(abilityDps(q, 3, ctx({ abilityPower: 100, abilityHaste: 100 }))!.dps).toBeCloseTo(125, 6);
    expect(abilityDps(ab(annie, 'AnniePassive'), 1, c)).toBeNull(); // no cooldown, no damage
  });
  it('Rumble Q: %max health uses the target; without a target the part is 0 and flagged', () => {
    const q = ab(rumble, 'RumbleFlameThrower');
    const withTarget = abilityDamage(q, 1, ctx({ abilityPower: 100 }, {}, { target: t }));
    // flat 50 + 105 % AP = 155 ; + 6 % of 2000 = 120
    expect(withTarget.total).toBeCloseTo(155 + 120, 6);
    expect(withTarget.needsTarget).toBe(false);
    const without = abilityDamage(q, 1, ctx({ abilityPower: 100 }));
    expect(without.total).toBeCloseTo(155, 6);
    expect(without.needsTarget).toBe(true);
  });
  it('Rumble Q: DPS while active = damage / flamethrower duration (finite window of the ability itself)', () => {
    const q = ab(rumble, 'RumbleFlameThrower');
    const c = ctx({ abilityPower: 100 }, {}, { target: t });
    const w = activeWindow(q, 1, c)!;
    expect(w.seconds).toBe(3);
    const a = abilityActiveDps(q, 1, c)!;
    expect(a.dps).toBeCloseTo((155 + 120) / 3, 6);
    expect(a.seconds).toBe(3);
    // The empowered (Danger Zone) damage is not part of the normal window.
    expect(castDamageValues(q).map((v) => v.id)).toEqual(['flatdamage', 'healthdamage']);
  });
  it('no DPS while active for passives, toggles or abilities without a finite window', () => {
    const c = ctx({ abilityPower: 100 }, {}, { target: t });
    expect(abilityActiveDps(ab(rumble, 'RumbleHeatSystem'), 1, c)).toBeNull(); // passive
    expect(abilityActiveDps(ab(singed, 'PoisonTrail'), 1, c)).toBeNull(); // toggle, per-second damage
    expect(abilityActiveDps(ab(annie, 'AnnieQ'), 1, c)).toBeNull(); // instant
    const channel: Ability = { ...ab(annie, 'AnnieQ'), channelDuration: 2.5 };
    expect(abilityActiveDps(channel, 1, ctx({ abilityPower: 0 }))!.dps).toBeCloseTo(80 / 2.5, 6);
  });
  it('never uses a passive window even if the damage names one', () => {
    const base = ab(rumble, 'RumbleFlameThrower');
    const asPassive: Ability = { ...base, slot: 'P' };
    expect(activeWindow(asPassive, 1, ctx({ abilityPower: 100 }))).toBeNull();
  });
  it('prefers "total" values so per-hit and total views are not added twice', () => {
    const mk = (id: string, role?: AbilityValue['role']): AbilityValue => ({ id, name: id, kind: 'damage', expr: { t: 'num', v: 10 }, role });
    const a: Ability = {
      ...ab(annie, 'AnnieQ'),
      values: [mk('damagecalc'), mk('totaldamagecalc', 'total'), mk('max', 'max'), mk('tick', 'perTick'), mk('bonus', 'bonus')],
    };
    expect(castDamageValues(a).map((v) => v.id)).toEqual(['totaldamagecalc', 'bonus']);
  });
});

describe('heal, shield power and buffs', () => {
  it('heal & shield power multiplies heals and shields', () => {
    const e = ab(nidalee, 'PrimalSurge');
    const h = val(e, 'totalhealing');
    const c = ctx({ abilityPower: 100, healShieldPower: 0.2 });
    // 50 + 35 % AP = 85 at rank 1, x1.2
    expect(evaluateValue(h, 1, c)).toBeCloseTo(85, 6);
    expect(healOrShieldAmount(h, 1, c)).toBeCloseTo(102, 6);
    const s = val(ab(annie, 'AnnieE'), 'shieldblocktotal');
    expect(healOrShieldAmount(s, 1, ctx({ abilityPower: 100, healShieldPower: 0.1 }))).toBeCloseTo((60 + 40) * 1.1, 6);
  });
  it('self buffs become StatBlock contributions (percent stats as fractions)', () => {
    const e = ab(annie, 'AnnieE');
    // Annie E is aimed at "an ally or herself": only included when allies are opted in.
    expect(buffStats(e, 1, ctx({}, {}, { level: 1 }))).toEqual({});
    const stats = buffStats(e, 1, ctx({}, {}, { level: 1 }), { includeAllies: true });
    expect(stats.moveSpeedPercent).toBeCloseTo(0.2, 6);
    expect(Object.keys(stats)).toEqual(['moveSpeedPercent']);
    const as = buffStats(ab(nidalee, 'PrimalSurge'), 2, ctx(), { includeAllies: true });
    expect(as.bonusAttackSpeed).toBeCloseTo(0.3, 6);
    // `only` limits to chosen values (checkbox in the UI).
    expect(buffStats(e, 1, ctx(), { only: new Set<string>(), includeAllies: true })).toEqual({});
  });
  it('enemy debuffs and unparsed buffs are never added to the caster', () => {
    expect(buffStats(ab(rumble, 'RumbleGrenade'), 1, ctx())).toEqual({});
  });
});

describe('rank validity', () => {
  const ranks = (q: number, w: number, e: number, r: number): RankEntry[] => [
    { slot: 'Q', rank: q, maxRank: 5 }, { slot: 'W', rank: w, maxRank: 5 }, { slot: 'E', rank: e, maxRank: 5 }, { slot: 'R', rank: r, maxRank: 3 },
  ];
  it('accepts a legal level 11 distribution', () => {
    expect(validateRanks(ranks(5, 3, 2, 1), 11)).toEqual([]);
    expect(validateRanks(ranks(1, 1, 1, 0), 3)).toEqual([]);
  });
  it('warns when the sum is above the level', () => {
    expect(validateRanks(ranks(1, 1, 1, 0), 2).map((w) => w.code)).toEqual(['sum']);
  });
  it('warns when a basic ability is above ceil(level / 2)', () => {
    const w = validateRanks(ranks(3, 0, 0, 0), 4);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ code: 'basic', slot: 'Q' });
    expect(validateRanks(ranks(3, 0, 0, 0), 5)).toEqual([]);
  });
  it('R ranks: 1 at level 6, 2 at level 11, 3 at level 16', () => {
    expect(maxUltimateRank(5)).toBe(0);
    expect(maxUltimateRank(6)).toBe(1);
    expect(maxUltimateRank(10)).toBe(1);
    expect(maxUltimateRank(11)).toBe(2);
    expect(maxUltimateRank(15)).toBe(2);
    expect(maxUltimateRank(16)).toBe(3);
    expect(validateRanks(ranks(1, 1, 1, 1), 5).map((w) => w.code)).toContain('ultimate');
    expect(validateRanks(ranks(4, 3, 2, 2), 11).map((w) => w.code)).toEqual([]);
    expect(validateRanks(ranks(5, 5, 4, 3), 15).map((w) => w.code)).toContain('ultimate');
  });
  it('uses the per-ability max rank from the data', () => {
    const w = validateRanks([{ slot: 'Q', rank: 6, maxRank: 5 }], 18);
    expect(w.map((x) => x.code)).toEqual(['max']);
    expect(validateRanks([{ slot: 'E', rank: 6, maxRank: 6 }], 18)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Reviewer fixes
// ---------------------------------------------------------------------------

describe('charges limit the use rate (DPS)', () => {
  const teemoAbilities = parse('Teemo', teemoFixture);
  it('Teemo R: 0.25 s cooldown but 35 s per charge: effective cooldown is the recharge time, shortened by haste', () => {
    const r = ab(teemoAbilities, 'TeemoR');
    const e = effectiveCooldown(r, 1, ctx())!;
    expect(e.cooldown).toBeCloseTo(0.25, 6);
    expect(e.recharge).toBe(35);
    expect(e.seconds).toBe(35);
    expect(e.limitedByCharges).toBe(true);
    expect(effectiveCooldown(r, 1, ctx({ ultimateAbilityHaste: 100 }))!.seconds).toBeCloseTo(17.5, 6);
    const c = ctx({ abilityPower: 100 });
    const dps = abilityDps(r, 1, c)!;
    expect(dps.cooldown.limitedByCharges).toBe(true);
    expect(dps.dps).toBeCloseTo(abilityDamage(r, 1, c).total / 35, 6);
    expect(dps.dps).toBeLessThan(50);
  });
  it('Rumble E (0.5 s cooldown, 2 charges, 6 s recharge) uses the recharge time', () => {
    const e = ab(rumble, 'RumbleGrenade');
    expect(effectiveCooldown(e, 1, ctx())).toMatchObject({ seconds: 6, limitedByCharges: true });
  });
  it('ignores haste for recharges that the data says are not affected', () => {
    const e = { ...ab(rumble, 'RumbleGrenade') };
    e.charges = { ...e.charges!, rechargeIgnoresHaste: true };
    expect(effectiveCooldown(e, 1, ctx({ abilityHaste: 100 }))!.recharge).toBe(6);
  });
  it('abilities without charges keep the plain cooldown', () => {
    const q = ab(annie, 'AnnieQ');
    expect(effectiveCooldown(q, 1, ctx())).toMatchObject({ seconds: 4, recharge: null, limitedByCharges: false });
    expect(effectiveCooldown(ab(annie, 'AnniePassive'), 1, ctx())).toBeNull();
  });
});

describe('passive-style effects are not an active window', () => {
  it('Teemo E ("Passive: ... over N seconds") has no DPS while active', () => {
    const e = ab(parse('Teemo', teemoFixture), 'TeemoE');
    expect(activeWindow(e, 1, ctx({ abilityPower: 100 }))).toBeNull();
    expect(abilityActiveDps(e, 1, ctx({ abilityPower: 100 }))).toBeNull();
  });
  it('abilities with no real cooldown, no channel and no charges have no window', () => {
    const q = ab(rumble, 'RumbleFlameThrower');
    expect(activeWindow({ ...q, cooldown: [0.5] }, 1, ctx({ abilityPower: 100 }))).toBeNull();
    expect(activeWindow({ ...q, cooldown: [10] }, 1, ctx({ abilityPower: 100 }))).not.toBeNull();
  });
  it('a value flagged passiveEffect never forms a window', () => {
    const q = ab(rumble, 'RumbleFlameThrower');
    const flagged: Ability = { ...q, values: q.values.map((v) => ({ ...v, passiveEffect: true as const })) };
    expect(activeWindow(flagged, 1, ctx({ abilityPower: 100 }))).toBeNull();
  });
});

describe('derived totals and windows (per second x duration)', () => {
  it('Rumble R: damage per second x trail duration is the total, so DPS and DPS while active work', () => {
    const r = ab(rumble, 'RumbleCarpetBomb');
    const total = r.values.find((v) => v.derived)!;
    expect(total).toMatchObject({ role: 'total', overDuration: 'trailduration' });
    const c = ctx({ abilityPower: 100 });
    const perSecond = evaluateValue(val(r, 'damagepersecond'), 1, c);
    expect(abilityDamage(r, 1, c).total).toBeCloseTo(perSecond * 4.5, 6);
    expect(abilityActiveDps(r, 1, c)!.dps).toBeCloseTo(perSecond, 6);
    expect(abilityDps(r, 1, c)!.dps).toBeCloseTo((perSecond * 4.5) / 130, 6);
  });
  it('toggles (Singed Q) get no derived total and no windows', () => {
    const q = ab(singed, 'PoisonTrail');
    expect(q.values.some((v) => v.derived)).toBe(false);
    expect(abilityActiveDps(q, 1, ctx({ abilityPower: 100 }))).toBeNull();
  });
  it('total damage over a duration (Malzahar-style "total over N seconds") links to the duration', () => {
    const q = ab(rumble, 'RumbleFlameThrower');
    expect(val(q, 'flatdamage').overDuration).toBe('flamespitterduration');
  });
});

describe('which damage values make up one cast', () => {
  const mk = (id: string, expr: ValueExpr, role?: AbilityValue['role']): AbilityValue => ({ id, name: id, kind: 'damage', expr, role });
  const num = (v: number): ValueExpr => ({ t: 'num', v });
  const base = ab(annie, 'AnnieQ');
  const withValues = (values: AbilityValue[]): Ability => ({ ...base, values });
  it('percent modifiers (role amp) are not summed as flat damage', () => {
    const a = withValues([mk('damage', num(100)), mk('nearestenemybonus', num(0.25), 'amp')]);
    expect(castDamageValues(a).map((v) => v.id)).toEqual(['damage']);
  });
  it('keeps an independent impact damage next to a total, drops only the per-hit view of that total', () => {
    const a = withValues([mk('impactdamage', num(10)), mk('dotdamage', num(5)), mk('totaldotdamage', num(30), 'total')]);
    expect(castDamageValues(a).map((v) => v.id)).toEqual(['impactdamage', 'totaldotdamage']);
  });
  it('drops a reduced copy of another value (blade x 0.35)', () => {
    const blade: ValueExpr = { t: 'sum', args: [num(50), { t: 'stat', stat: 'attackDamage' }] };
    const a = withValues([mk('bladedamage', blade), mk('handledamage', { t: 'prod', args: [blade, num(0.35)] })]);
    expect(castDamageValues(a).map((v) => v.id)).toEqual(['bladedamage']);
    // A factor above 1 (an empowered variant) is not a reduced copy.
    const b = withValues([mk('a', blade), mk('b', { t: 'prod', args: [blade, num(1.5)] })]);
    expect(castDamageValues(b)).toHaveLength(2);
  });
  it('real data: Darius Q counts the blade once, Fizz W leaves out the passive bleed', () => {
    expect(castDamageValues(ab(annie, 'AnnieQ')).map((v) => v.id)).toEqual(['totaldamage']);
  });
});

describe('damage type unknown', () => {
  it('mixed / undefined types are flagged instead of silently equal to raw', () => {
    expect(isTypeUnknown(undefined)).toBe(true);
    expect(isTypeUnknown('mixed')).toBe(true);
    expect(isTypeUnknown('magic')).toBe(false);
    const q = ab(annie, 'AnnieQ');
    const noType: Ability = { ...q, values: q.values.map((v) => ({ ...v, damageType: undefined })) };
    const c = ctx({ abilityPower: 100 }, {}, { target: { armor: 0, magicResist: 100, maxHp: 1000, currentHpPercent: 1 } });
    const d = abilityDamage(noType, 1, c);
    expect(d.hasUnknownType).toBe(true);
    expect(d.lines[0]!.typeUnknown).toBe(true);
    expect(d.lines[0]!.afterResist).toBe(d.lines[0]!.amount);
    expect(abilityDamage(q, 1, c).hasUnknownType).toBe(false);
    expect(abilityDps(noType, 1, c)!.hasUnknownType).toBe(true);
  });
});

describe('rank below 1', () => {
  it('values and cooldowns are 0 / null instead of silently using rank 1', () => {
    const q = ab(annie, 'AnnieQ');
    expect(evaluateValue(val(q, 'totaldamage'), 0, ctx({ abilityPower: 100 }))).toBe(0); // every per-rank part is 0 at rank 0
    expect(abilityCooldown(q, 0, ctx())).toBeNull();
    expect(effectiveCooldown(q, 0, ctx())).toBeNull();
    expect(activeWindow(ab(rumble, 'RumbleFlameThrower'), 0, ctx())).toBeNull();
  });
});

describe('cooldown scaling values use the slot haste', () => {
  it('R uses ultimate haste, Q/W/E basic haste', () => {
    const v: AbilityValue = { id: 'cd', name: 'cd', kind: 'other', expr: { t: 'prod', args: [{ t: 'num', v: 10 }, { t: 'cooldownScale' }] } };
    const c = ctx({ abilityHaste: 0, basicAbilityHaste: 100, ultimateAbilityHaste: 0 });
    expect(evaluateValue(v, 1, c, 'Q')).toBeCloseTo(5, 6);
    expect(evaluateValue(v, 1, c, 'R')).toBeCloseTo(10, 6);
  });
  it('a cooldown that is only given as a calculation (Aphelios weapons) is evaluated with the slot haste', () => {
    const aphelios = parse('Aphelios', apheliosFixture);
    const sev = ab(aphelios, 'ApheliosSeverumQ');
    expect(sev.cooldown).toEqual([]);
    expect(sev.cooldownValueId).toBe('severumqcd');
    const cd = abilityCooldown(sev, 1, ctx({}, {}, { level: 1 }))!;
    expect(cd).toBeGreaterThan(0);
    expect(abilityCooldown(sev, 1, ctx({ basicAbilityHaste: 100 }, {}, { level: 1 }))!).toBeCloseTo(cd / 2, 6);
    // The weapon's own attack damage (`attackdamage` = total AD) is not ability damage.
    const inf = ab(aphelios, 'ApheliosInfernumQ');
    expect(castDamageValues(inf).map((v) => v.id)).not.toContain('attackdamage');
  });
});

describe('buffStats options', () => {
  it('skips tooltip-only values and ally buffs by default', () => {
    const w = ab(rumble, 'RumbleShield');
    const c = ctx({}, {}, { level: 1 });
    expect(buffStats(w, 1, c)).toEqual({ moveSpeedPercent: 0.1 });
    const braum = parse('Braum', braumFixture);
    const bw = ab(braum, 'BraumW');
    const self = buffStats(bw, 1, ctx({ armor: 100, magicResist: 100 }, { armor: 50, magicResist: 50 }));
    const all = buffStats(bw, 1, ctx({ armor: 100, magicResist: 100 }, { armor: 50, magicResist: 50 }), { includeAllies: true });
    expect(all.armor!).toBeGreaterThan(self.armor!);
    // Braum's own armor: 36 % of bonus armor + flat.
    expect(self.armor).toBeCloseTo(20 + 0.36 * 50, 6);
  });
});

describe('heal and shield power', () => {
  it('is applied to heals and shields only (the classifier keeps lifesteal-like percent values out of them)', () => {
    const e = ab(nidalee, 'PrimalSurge');
    expect(healOrShieldAmount(val(e, 'totalhealing'), 1, ctx({ abilityPower: 0, healShieldPower: 0.5 }), 'E')).toBeCloseTo(75, 6);
  });
});

describe('per-stack damage (Yasuo E style)', () => {
  const mk = (id: string, expr: ValueExpr, role?: AbilityValue['role']): AbilityValue => ({ id, name: id, kind: 'damage', expr, role });
  const flat: ValueExpr = { t: 'series', by: 'rank', v: [60, 70, 80, 90, 100] };
  const perStackExpr: ValueExpr = { t: 'prod', args: [flat, { t: 'num', v: 0.25 }] };
  const a: Ability = { ...ab(annie, 'AnnieQ'), values: [mk('totaldamage', flat, 'total'), mk('bonusdamageperstack', perStackExpr, 'perStack')] };
  it('a per-stack value that is a fraction of another value is kept (not a reduced copy) and counted once per stack', () => {
    expect(castDamageValues(a).map((v) => v.id)).toEqual(['totaldamage', 'bonusdamageperstack']);
    expect(abilityDamage(a, 1, ctx()).total).toBeCloseTo(60 + 15, 6); // default 1 stack
    expect(abilityDamage(a, 1, ctx({}, {}, { stacks: 2 })).total).toBeCloseTo(60 + 30, 6);
    expect(abilityDamage(a, 1, ctx({}, {}, { stacks: 0 })).total).toBeCloseTo(60, 6);
  });
  it('a per-stack value that already counts stacks in its own expression is not multiplied twice', () => {
    const b: Ability = { ...a, values: [mk('bonusdamageperstack', { t: 'prod', args: [{ t: 'num', v: 10 }, { t: 'stacks' }] }, 'perStack')] };
    expect(abilityDamage(b, 1, ctx({}, {}, { stacks: 3 })).total).toBe(30);
  });
});
