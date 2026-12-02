import { describe, expect, it } from 'vitest';
import type { Ability, AbilityValue, ChampionAbilities } from '../types';
import { PARSER_VERSION, buildChampionAbilities, resourceFromName } from './abilityParser';
import {
  annieFixture, apheliosFixture, braumFixture, nidaleeFixture, rumbleFixture, singedFixture, teemoFixture,
} from './abilityFixtures';
import type { Json } from './abilityFormula';
import { classifyValue } from './abilityClassify';
import { buffStats } from './abilities';
import { emptyStats } from './stats';
import { parseTooltip } from './abilityTooltip';

const parse = (championId: string, f: { dd: Json; cd: Json }): ChampionAbilities =>
  buildChampionAbilities({ championId, version: '16.23.1', patchFolder: '16.23', dd: f.dd, cd: f.cd });

const annie = parse('Annie', annieFixture);
const rumble = parse('Rumble', rumbleFixture);
const nidalee = parse('Nidalee', nidaleeFixture);
const aphelios = parse('Aphelios', apheliosFixture);
const singed = parse('Singed', singedFixture);
const teemo = parse('Teemo', teemoFixture);
const braum = parse('Braum', braumFixture);

const ab = (r: ChampionAbilities, id: string): Ability => {
  const a = r.abilities.find((x) => x.id === id);
  if (!a) throw new Error(`no ability ${id}`);
  return a;
};
const val = (a: Ability, id: string): AbilityValue => {
  const v = a.values.find((x) => x.id === id);
  if (!v) throw new Error(`no value ${id} in ${a.id}: ${a.values.map((x) => x.id).join(',')}`);
  return v;
};

describe('resourceFromName', () => {
  it('maps Data Dragon partype names', () => {
    expect(resourceFromName('Mana')).toBe('mana');
    expect(resourceFromName('Energy')).toBe('energy');
    expect(resourceFromName('None')).toBe('none');
    expect(resourceFromName('')).toBe('none');
    expect(resourceFromName('Heat')).toBe('heat');
    expect(resourceFromName('Blood Well')).toBe('other');
  });
});

describe('Annie (basic ability, AP ratio)', () => {
  it('lists passive, Q, W, E, R in order with the resource of the champion', () => {
    expect(annie.abilities.map((a) => a.slot)).toEqual(['P', 'Q', 'W', 'E', 'R']);
    expect(annie.resource).toBe('mana');
    expect(annie.patchFolder).toBe('16.23');
  });
  it('Q: damage per rank + 80 % AP as magic damage taken from the tooltip tag', () => {
    const q = ab(annie, 'AnnieQ');
    const d = val(q, 'totaldamage');
    expect(d.kind).toBe('damage');
    expect(d.damageType).toBe('magic');
    expect(d.damageTypeSource).toBe('tooltip');
    expect(d.expr).toEqual({
      t: 'sum',
      args: [
        { t: 'series', by: 'rank', v: [80, 125, 170, 215, 260] },
        { t: 'prod', args: [{ t: 'series', by: 'rank', v: [expect.closeTo(0.8, 5)] }, { t: 'stat', stat: 'abilityPower' }] },
      ],
    });
    expect(q.unparsedCount).toBe(0);
  });
  it('Q: cooldown, cost, range, cast time and missile speed match the Data Dragon arrays (index conventions)', () => {
    const q = ab(annie, 'AnnieQ');
    const dd = (annieFixture.dd as Json).spells[0];
    // Data Dragon: cooldown [4,4,4,4,4], cost [60..80], range [625].
    expect(dd.cooldown).toEqual([4, 4, 4, 4, 4]);
    expect(q.cooldown).toEqual([4]);
    expect(q.cost).toMatchObject({ values: dd.cost, resource: 'mana', perSecond: false });
    expect(q.range).toEqual([625]);
    expect(q.castTime).toBeCloseTo(0.25, 5);
    expect(q.missileSpeed).toBe(1400);
    expect(q.maxRank).toBe(5);
  });
  it('Community Dragon index conventions: cooldownTime index 1..5 = rank 1..5, mana index 0 = rank 1 (same numbers as Data Dragon)', () => {
    // Remove the Data Dragon arrays so the parser has to read the Community Dragon ones.
    const dd: Json = JSON.parse(JSON.stringify(rumbleFixture.dd));
    const ddQ = dd.spells[0];
    expect(ddQ.cooldown).toEqual([10, 9, 8, 7, 6]);
    delete ddQ.cooldown;
    const r = buildChampionAbilities({ championId: 'Rumble', version: '1', patchFolder: 'x', dd, cd: rumbleFixture.cd });
    expect(ab(r, 'RumbleFlameThrower').cooldown).toEqual([10, 9, 8, 7, 6]);
    const ddAnnie: Json = JSON.parse(JSON.stringify(annieFixture.dd));
    ddAnnie.spells[0].cost = [0, 0, 0, 0, 0];
    const rAnnie = buildChampionAbilities({ championId: 'Annie', version: '1', patchFolder: 'x', dd: ddAnnie, cd: annieFixture.cd });
    expect(ab(rAnnie, 'AnnieQ').cost?.values).toEqual([60, 65, 70, 75, 80]);
  });
  it('R has 3 ranks and per-rank cooldown from Data Dragon', () => {
    const r = ab(annie, 'AnnieR');
    expect(r.maxRank).toBe(3);
    expect(r.cooldown).toEqual([130, 115, 100]);
    expect(r.cost?.values).toEqual([100]);
  });
  it('E: shield, duration and move speed buff with a stat key a StatBlock can take', () => {
    const e = ab(annie, 'AnnieE');
    expect(val(e, 'shieldblocktotal').kind).toBe('shield');
    const ms = val(e, 'movespeedcalc');
    expect(ms.kind).toBe('buff');
    expect(ms.buffStat).toBe('moveSpeedPercent');
    expect(ms.percent).toBe(true);
    expect(val(e, 'shieldduration')).toMatchObject({ kind: 'duration', seconds: true });
  });
  it('passive: values per champion level, stun duration is a stun CC', () => {
    const p = ab(annie, 'AnniePassive');
    expect(p.maxRank).toBe(1);
    expect(p.cost).toBeNull();
    const stun = val(p, 'stunduration');
    expect(stun).toMatchObject({ kind: 'cc', ccType: 'stun', seconds: true });
    expect(stun.expr).toMatchObject({ t: 'series', by: 'level' });
  });
});

describe('Rumble (%max HP, minion / monster modifiers, shield, slow, shred, charges)', () => {
  it('Q: flat + 6-8 % max health damage over the flamethrower duration', () => {
    const q = ab(rumble, 'RumbleFlameThrower');
    const flat = val(q, 'flatdamage');
    const hp = val(q, 'healthdamage');
    expect(flat).toMatchObject({ kind: 'damage', damageType: 'magic', overDuration: 'flamespitterduration' });
    expect(hp).toMatchObject({ kind: 'damage', damageType: 'magic', percent: true, overDuration: 'flamespitterduration' });
    expect(JSON.stringify(hp.expr)).toContain('"targetHp"');
    expect(val(q, 'flamespitterduration')).toMatchObject({ kind: 'duration', seconds: true });
    // Danger Zone (empowered) damage has its own role.
    expect(val(q, 'empowereddamage').role).toBe('empowered');
  });
  it('Q: minion modifier and monster damage cap', () => {
    const q = ab(rumble, 'RumbleFlameThrower');
    expect(val(q, 'minionmod')).toMatchObject({ kind: 'minionModifier', percent: true });
    expect(val(q, 'monstercap')).toMatchObject({ kind: 'monsterModifier', role: 'cap' });
  });
  it('helper spells (spray, missiles) are not separate abilities and their numbers still resolve', () => {
    const ids = rumble.abilities.map((a) => a.id);
    expect(ids).not.toContain('RumbleFlameThrowerSpray');
    expect(ids).not.toContain('RumbleCarpetBombMissile');
    expect(val(ab(rumble, 'RumbleCarpetBomb'), 'damagepersecond')).toMatchObject({ kind: 'damage', role: 'perSecond' });
  });
  it('W: shield and a move speed buff (shield duration uses the explicit index)', () => {
    const w = ab(rumble, 'RumbleShield');
    expect(val(w, 'totalshield').kind).toBe('shield');
    expect(val(w, 'movespeed')).toMatchObject({ kind: 'buff', buffStat: 'moveSpeedPercent' });
    expect(val(w, 'shieldduration.1').expr).toEqual({ t: 'num', v: 1.5 });
  });
  it('E: slow strength, slow duration, magic resist shred and ammo charges', () => {
    const e = ab(rumble, 'RumbleGrenade');
    expect(val(e, 'baseslowamount')).toMatchObject({ kind: 'slow', ccType: 'slow', percent: true });
    expect(val(e, 'slowduration')).toMatchObject({ kind: 'cc', ccType: 'slow', seconds: true });
    expect(val(e, 'percmagicpen')).toMatchObject({ kind: 'debuff', target: 'enemy', buffStat: 'magicResist' });
    expect(e.charges).toEqual({ max: [2], rechargeTime: [6] });
    expect(e.isToggle).toBe(false);
  });
  it('resource is heat; abilities have no cost', () => {
    expect(rumble.resource).toBe('heat');
    expect(ab(rumble, 'RumbleFlameThrower').cost).toBeNull();
  });
});

describe('Nidalee (forms)', () => {
  it('shows every form grouped under its slot with form labels', () => {
    const q = nidalee.abilities.filter((a) => a.slot === 'Q');
    expect(q.map((a) => [a.id, a.group])).toEqual([['JavelinToss', 'Human Form'], ['Takedown', 'Cougar Form']]);
    expect(nidalee.abilities.filter((a) => a.slot === 'W').map((a) => a.id)).toEqual(['Bushwhack', 'Pounce']);
    expect(nidalee.abilities.filter((a) => a.slot === 'E').map((a) => a.id)).toEqual(['PrimalSurge', 'Swipe']);
  });
  it('helper spells (Bushwhack damage, hunt markers) are not separate abilities', () => {
    const ids = nidalee.abilities.map((a) => a.id);
    expect(ids).not.toContain('BushwhackDamage');
    expect(ids).not.toContain('NidaleePassiveHunted');
  });
  it('human Q: min / max damage; E: heal with a health scaling and an attack speed buff', () => {
    const q = ab(nidalee, 'JavelinToss');
    expect(val(q, 'humanminimumdamage')).toMatchObject({ kind: 'damage', damageType: 'magic' });
    expect(val(q, 'humanmaximumdamage')).toMatchObject({ kind: 'damage', role: 'max' });
    const e = ab(nidalee, 'PrimalSurge');
    expect(val(e, 'totalhealing').kind).toBe('heal');
    expect(val(e, 'bonusas')).toMatchObject({ kind: 'buff', buffStat: 'bonusAttackSpeed' });
  });
  it('cougar forms without Data Dragon text list their calculations, with an icon from Community Dragon', () => {
    const takedown = ab(nidalee, 'Takedown');
    expect(takedown.tooltip).toBe('');
    expect(takedown.icon.dd).toBeUndefined();
    expect(takedown.icon.cdragon).toBe('assets/characters/nidalee/hud/icons2d/nidalee_q2.png');
    expect(takedown.values.length).toBeGreaterThan(0);
    // Pounce / swipe damage of the cougar form sit in the R (transform) ability's calculations.
    const r = ab(nidalee, 'AspectOfTheCougar');
    expect(r.values.map((v) => v.id)).toEqual(expect.arrayContaining(['totalpouncedamage', 'totalswipedamage', 'totaltakedowndamage']));
    // Swipe scales with bonus AD and AP: no damage type is guessed for mixed scalings.
    expect(val(r, 'totalswipedamage').damageType).toBeUndefined();
  });
  it('guesses the damage type from the scalings (flagged inferred) when there is no tooltip tag', () => {
    const passive = val(ab(rumble, 'RumbleHeatSystem'), 'totalbasedamage');
    expect(passive).toMatchObject({ kind: 'damage', damageType: 'magic', damageTypeSource: 'inferred' });
  });
});

describe('Aphelios (five weapons)', () => {
  const weapons = aphelios.abilities.filter((a) => a.slot === 'Q');
  it('lists all five weapon Qs, each with its weapon attack info, and drops the empty tooltip wrapper', () => {
    expect(weapons.map((a) => a.group).sort()).toEqual(['Calibrum', 'Crescendum', 'Gravitum', 'Infernum', 'Severum']);
    expect(weapons.every((a) => a.weaponAttack?.name === a.group)).toBe(true);
    expect(aphelios.abilities.map((a) => a.id)).not.toContain('ApheliosQ_ClientTooltipWrapper');
  });
  it('takes the attack range from the data when the weapon has one (Crescendum 500)', () => {
    expect(weapons.find((a) => a.group === 'Crescendum')?.weaponAttack?.range).toBe(500);
  });
  it('weapon numbers: Infernum wave damage scales with bonus AD and AP', () => {
    const inf = weapons.find((a) => a.group === 'Infernum')!;
    expect(val(inf, 'qwavedamage').kind).toBe('damage');
    expect(JSON.stringify(val(inf, 'qwavedamage').expr)).toContain('bonusAttackDamage');
  });
  it('unresolved nested localisation placeholders are not values', () => {
    const r = ab(aphelios, 'ApheliosR');
    expect(r.values.map((v) => v.id)).toEqual(['maxdamage']);
  });
});

describe('toggles, charges, CC, unparsed', () => {
  it('Singed Q: a toggle with cost per second and damage per second', () => {
    const q = ab(singed, 'PoisonTrail');
    expect(q.isToggle).toBe(true);
    expect(q.cost).toMatchObject({ values: [13], resource: 'mana', perSecond: true });
    expect(val(q, 'damagepersecond')).toMatchObject({ kind: 'damage', role: 'perSecond', damageType: 'magic' });
  });
  it('Teemo R: ammo charges per rank with recharge time and a slow', () => {
    const r = ab(teemo, 'TeemoR');
    expect(r.charges).toEqual({ max: [3, 4, 5], rechargeTime: [35, 30, 25] });
    expect(r.maxRank).toBe(3);
    expect(val(r, 'slowamount')).toMatchObject({ kind: 'slow', percent: true });
  });
  it('Braum: damage reduction / shield and knock-up CC', () => {
    const r = ab(braum, 'BraumRWrapper');
    expect(val(r, 'maxknockup')).toMatchObject({ kind: 'cc', ccType: 'knockup' });
    const e = ab(braum, 'BraumE');
    expect(val(e, 'shieldfacingdramount')).toMatchObject({ kind: 'damageReduction', percent: true });
  });
  it('flags values it cannot understand as unparsed and keeps the raw data', () => {
    const cd: Json = JSON.parse(JSON.stringify(annieFixture.cd));
    cd['Characters/Annie/Spells/AnnieQAbility/AnnieQ'].mSpell.mSpellCalculations.TotalDamage.mFormulaParts.push({ __type: '{12345678}', mystery: true });
    const r = buildChampionAbilities({ championId: 'Annie', version: '16.23.1', patchFolder: '16.23', dd: annieFixture.dd, cd });
    const q = ab(r, 'AnnieQ');
    const d = val(q, 'totaldamage');
    expect(d.unparsed).toBe(true);
    expect(d.raw).toEqual({ __type: '{12345678}', mystery: true });
    expect(q.unparsedCount).toBe(1);
  });
  it('a tooltip placeholder that exists nowhere is unparsed, not dropped', () => {
    const dd: Json = JSON.parse(JSON.stringify(annieFixture.dd));
    dd.spells[0].tooltip += ' and <magicDamage>{{ nonexistentvalue }} magic damage</magicDamage>';
    const q = ab(buildChampionAbilities({ championId: 'Annie', version: '1', patchFolder: '16.23', dd, cd: annieFixture.cd }), 'AnnieQ');
    expect(val(q, 'nonexistentvalue').unparsed).toBe(true);
  });
  it('returns an empty list when the character record is missing', () => {
    const r = buildChampionAbilities({ championId: 'X', version: '1', patchFolder: 'latest', dd: { partype: 'Mana', spells: [] }, cd: {} });
    expect(r.abilities).toEqual([]);
  });
});

describe('reviewer fixes', () => {
  it('helper forms without numbers of their own are dropped (Teemo E DoT, Teemo R trap), real recasts stay', () => {
    const ids = teemo.abilities.map((a) => a.id);
    expect(ids).not.toContain('TeemoEDot');
    expect(ids).not.toContain('TeemoRTrap');
    expect(ids).toEqual(['TeemoPassive', 'TeemoQ', 'TeemoW', 'TeemoE', 'TeemoR'].filter((i) => ids.includes(i)));
  });
  it('numbers in the "Passive:" part of a tooltip are flagged passiveEffect, the active part is not', () => {
    const e = ab(teemo, 'TeemoE');
    const passive = e.values.filter((v) => v.passiveEffect);
    expect(passive.length).toBeGreaterThan(0);
    expect(val(ab(rumble, 'RumbleFlameThrower'), 'flatdamage').passiveEffect).toBeUndefined();
  });
  it('a cooldown that exists only as a calculation is remembered (Aphelios Severum)', () => {
    const sev = ab(aphelios, 'ApheliosSeverumQ');
    expect(sev.cooldownValueId).toBe('severumqcd');
  });
  it('the weapon attack damage (`attackdamage`) is not cast damage', () => {
    const inf = ab(aphelios, 'ApheliosInfernumQ');
    expect(val(inf, 'attackdamage').role).toBe('secondary');
  });
  it('has a parser version for the data cache key', () => {
    expect(PARSER_VERSION).toBeGreaterThanOrEqual(2);
  });
});

/** A one-ability champion: tooltip + calculations + data values, slot Q. */
function mini(tooltip: string, calcs: Json, dataValues: Json[]): Ability {
  const path = 'Characters/T/Spells/TQAbility/TQ';
  const cd: Json = {
    'Characters/T/CharacterRecords/Root': { spells: [path], mAbilities: [] },
    [path]: { mSpell: { DataValues: dataValues, mSpellCalculations: calcs, cooldownTime: [0, 10, 10, 10, 10, 10, 10] } },
  };
  const dd: Json = { partype: 'Mana', spells: [{ id: 'TQ', name: 'Q', tooltip, maxrank: 5, cooldown: [10], cost: [0], resource: 'No Cost', costType: 'No Cost', image: { full: 'q.png' } }], passive: { name: 'p', description: '', image: { full: 'p.png' } } };
  return buildChampionAbilities({ championId: 'T', version: '1', patchFolder: 'x', dd, cd }).abilities.find((a) => a.id === 'TQ')!;
}
const dv = (name: string, v: number): Json => ({ name, values: [0, v, v, v, v, v, v] });
const calc = (parts: Json[]): Json => ({ __type: 'GameCalculation', mFormulaParts: parts });
const named = (n: string): Json => ({ __type: 'NamedDataValueCalculationPart', mDataValue: n });


describe('window links need evidence (re-review fixes)', () => {
  it('Garen-like Q: a total damage is not linked to an unrelated move speed duration', () => {
    const q = mini(
      'Garen gains <speed>{{ msamount*100 }}% Move Speed</speed> for {{ movementspeedduration }} seconds. His next attack deals <physicalDamage>{{ totaldamage }} physical damage</physicalDamage>.',
      { TotalDamage: calc([named('Base')]) },
      [dv('Base', 30), dv('MSAmount', 0.35), dv('MovementSpeedDuration', 2.5)],
    );
    const total = q.values.find((v) => v.id === 'totaldamage')!;
    expect(total.role).toBe('total');
    expect(total.overDuration).toBeUndefined();
    expect(q.values.some((v) => v.derived)).toBe(false);
  });
  it('a total in the same sentence as a duration is linked; "over N seconds" too', () => {
    const q = mini(
      'Deals <magicDamage>{{ totaldamage }} magic damage</magicDamage> during {{ burnduration }} seconds.',
      { TotalDamage: calc([named('Base')]) },
      [dv('Base', 30), dv('BurnDuration', 3)],
    );
    expect(q.values.find((v) => v.id === 'totaldamage')!.overDuration).toBe('burnduration');
  });
  it('a total that multiplies by the duration (Katarina R "x 2.5") is linked even across sentences', () => {
    const q = mini(
      'Each knife deals <magicDamage>{{ damagecalc }} magic damage</magicDamage>. The blades last {{ duration }} seconds. Total: <magicDamage>{{ totaldamagecalc }}</magicDamage>.',
      {
        DamageCalc: calc([named('Base')]),
        TotalDamageCalc: { __type: 'GameCalculationModified', mModifiedGameCalculation: 'DamageCalc', mMultiplier: named('Duration') },
      },
      [dv('Base', 25), dv('Duration', 2.5)],
    );
    expect(q.values.find((v) => v.id === 'totaldamagecalc')!.overDuration).toBe('duration');
  });
  it('derived per-second totals need the duration in the same sentence or a zone / trail style name', () => {
    const grow = mini(
      'Deals <magicDamage>{{ damagepersecond }} magic damage</magicDamage> per second. The storm grows for {{ growthduration }} seconds.',
      { DamagePerSecond: calc([named('Base')]) },
      [dv('Base', 40), dv('GrowthDuration', 5)],
    );
    expect(grow.values.some((v) => v.derived)).toBe(false);
    const trail = mini(
      'Leaves a trail for {{ trailduration }} seconds. It deals <magicDamage>{{ damagepersecond }} magic damage</magicDamage> per second.',
      { DamagePerSecond: calc([named('Base')]) },
      [dv('Base', 40), dv('TrailDuration', 5)],
    );
    expect(trail.values.find((v) => v.derived)).toMatchObject({ id: 'damagepersecond.total', overDuration: 'trailduration' });
  });
  it('real data: Rumble R keeps its derived window (trail duration), Nidalee W (dot duration) too', () => {
    expect(ab(rumble, 'RumbleCarpetBomb').values.find((v) => v.derived)?.overDuration).toBe('trailduration');
    expect(ab(nidalee, 'Bushwhack').values.find((v) => v.derived)?.overDuration).toBe('dotduration');
  });
});

describe('passive sections of a tooltip', () => {
  it('Fizz-style "<spellPassive>Passive</spellPassive>:" values are passive effects until the Active label', () => {
    const t = parseTooltip('<spellPassive>Passive</spellPassive>: bleeds for <magicDamage>{{ dotdamage }}</magicDamage> over {{ d }} seconds.<br /><br /><spellActive>Active</spellActive>: deals <magicDamage>{{ activedamage }}</magicDamage>.');
    expect(t.map((x) => [x.name, x.section])).toEqual([['dotdamage', 'passive'], ['d', 'passive'], ['activedamage', 'active']]);
  });
  it('a passive section ends at the next paragraph break; words like "his passive" or "is active" do not open one', () => {
    const t = parseTooltip('<spellPassive>Passive:</spellPassive> grants {{ a }} AP.<br /><br />Tibbers is active for {{ b }} seconds and his passive deals {{ c }}.');
    expect(t.map((x) => [x.name, x.section])).toEqual([['a', 'passive'], ['b', null], ['c', null]]);
  });
  it('real data: Teemo E stays passive, Annie R numbers are not flagged', () => {
    expect(ab(teemo, 'TeemoE').values.some((v) => v.passiveEffect)).toBe(true);
    const r = ab(annie, 'AnnieR');
    expect(val(r, 'initialburstdamage').passiveEffect).toBeUndefined();
    expect(val(r, 'tibbersauradamage').passiveEffect).toBeUndefined();
  });
});

describe('classifier nits', () => {
  it('stack damage (Yasuo E) has the perStack role and is kept apart from cast damage', () => {
    const v = classifyValue({ id: 'bonusdamageperstack', expr: { t: 'num', v: 0.25 }, tokens: parseTooltip('<magicDamage>{{ bonusdamageperstack*100 }}% bonus damage</magicDamage>') });
    expect(v.role).toBe('perStack');
  });
  it('"Current: X/Y Ability Power" is a progress display, not a buff', () => {
    const v = classifyValue({ id: 'e2', expr: { t: 'num', v: 100 }, tokens: parseTooltip('Current: <scaleAP>{{ f2.1 }}/{{ e2 }} Ability Power</scaleAP>') });
    expect(v.kind).toBe('other');
    expect(v.buffStat).toBeUndefined();
  });
  it('a "...tooltip" buff is display-only only when the same ability has the plain value too (Rammus W keeps its armor)', () => {
    const lone = mini(
      'Rammus gains <scaleArmor>{{ bonusarmortooltip }} Armor</scaleArmor> and <scaleMR>{{ bonusmrtooltip }} Magic Resist</scaleMR>.',
      {},
      [dv('BonusArmorTooltip', 30), dv('BonusMRTooltip', 20)],
    );
    expect(lone.values.map((v) => [v.id, v.kind, v.buffStat, v.tooltipOnly])).toEqual([['bonusarmortooltip', 'buff', 'armor', undefined], ['bonusmrtooltip', 'buff', 'magicResist', undefined]]);
    expect(buffStats(lone, 1, { base: emptyStats(), total: emptyStats(), level: 1 })).toEqual({ armor: 30, magicResist: 20 });
    const dup = mini(
      'Gains <scaleArmor>{{ bonusarmor }} Armor</scaleArmor> (<scaleArmor>{{ bonusarmortooltip }} Armor</scaleArmor>).',
      {},
      [dv('BonusArmor', 30), dv('BonusArmorTooltip', 30)],
    );
    expect(dup.values.find((v) => v.id === 'bonusarmortooltip')!.tooltipOnly).toBe(true);
    expect(dup.values.find((v) => v.id === 'bonusarmor')!.tooltipOnly).toBeUndefined();
  });
  it('a per-stack buff (Garen W resist per stack) is skipped without a stack count', () => {
    const stackCalc: Json = { ResistsForTooltip: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'BuffCounterByNamedDataValueCalculationPart', mBuffName: 'x', mDataValue: 'Per' }] } };
    const q = mini('Garen has <scaleArmor>{{ resistsfortooltip }} Armor</scaleArmor> per stack.', stackCalc, [dv('Per', 0.2)]);
    const c = { base: emptyStats(), total: emptyStats(), level: 1 };
    expect(buffStats(q, 1, c)).toEqual({});
    expect(buffStats(q, 1, { ...c, stacks: 10 })).toEqual({ armor: 2 });
  });
});

describe('windows: clause evidence only (re-review 3)', () => {
  function mini2(tooltip: string, calcs: Json, dataValues: Json[]): Ability {
    const path = 'Characters/T/Spells/TQAbility/TQ';
    const cd: Json = {
      'Characters/T/CharacterRecords/Root': { spells: [path], mAbilities: [] },
      [path]: { mSpell: { DataValues: dataValues, mSpellCalculations: calcs, cooldownTime: [0, 10, 10, 10, 10, 10, 10] } },
    };
    const dd: Json = { partype: 'Mana', spells: [{ id: 'TQ', name: 'Q', tooltip, maxrank: 5, cooldown: [10], cost: [0], resource: 'No Cost', costType: 'No Cost', image: { full: 'q.png' } }], passive: { name: 'p', description: '', image: { full: 'p.png' } } };
    return buildChampionAbilities({ championId: 'T', version: '1', patchFolder: 'x', dd, cd }).abilities.find((a) => a.id === 'TQ')!;
  }
  const dv = (name: string, v: number): Json => ({ name, values: [0, v, v, v, v, v, v] });
  const calc = (n: string): Json => ({ __type: 'GameCalculation', mFormulaParts: [{ __type: 'NamedDataValueCalculationPart', mDataValue: n }] });
  it('Zilean-style: a bomb fuse duration in the same sentence is not a damage window', () => {
    const q = mini2('Throws a bomb that explodes after {{ fuseduration }} seconds, dealing <magicDamage>{{ totaldamage }} magic damage</magicDamage>.', { TotalDamage: calc('Base') }, [dv('Base', 50), dv('FuseDuration', 3)]);
    expect(q.values.find((v) => v.id === 'totaldamage')!.overDuration).toBeUndefined();
  });
  it('Kayle-style: a shred duration after damage and a shred effect word is not a window', () => {
    const q = mini2('Deals <magicDamage>{{ totaldamage }} magic damage</magicDamage> and reduces armor by 10% for {{ shredduration }} seconds.', { TotalDamage: calc('Base') }, [dv('Base', 50), dv('ShredDuration', 4)]);
    expect(q.values.find((v) => v.id === 'totaldamage')!.overDuration).toBeUndefined();
  });
  it('Sona-style: an aura buff duration is not a window (aura alone is no evidence)', () => {
    const q = mini2('Deals <magicDamage>{{ damagepersecond }} magic damage</magicDamage> per second. Allies gain speed for {{ auraduration }} seconds.', { DamagePerSecond: calc('Base') }, [dv('Base', 20), dv('AuraDuration', 3)]);
    expect(q.values.some((v) => v.derived)).toBe(false);
  });
  it('same clause "dealing X damage for Y seconds" is a window', () => {
    const r = mini2('Burns, dealing <magicDamage>{{ totaldamage }} magic damage</magicDamage> for {{ burnduration }} seconds.', { TotalDamage: calc('Base') }, [dv('Base', 50), dv('BurnDuration', 3)]);
    expect(r.values.find((v) => v.id === 'totaldamage')!.overDuration).toBe('burnduration');
  });
  it('Garen E style: "spins for Y seconds, dealing X damage" is a window (duration first)', () => {
    const q = mini2('Garen spins for {{ duration }} seconds, dealing <physicalDamage>{{ totaldamage }} physical damage</physicalDamage> several times.', { TotalDamage: calc('Base') }, [dv('Base', 80), dv('Duration', 3)]);
    expect(q.values.find((v) => v.id === 'totaldamage')!.overDuration).toBe('duration');
  });
  it('Anivia-style growth durations never derive a total', () => {
    const q = mini2('The storm deals <magicDamage>{{ damagepersecond }} magic damage</magicDamage> per second and grows.', { DamagePerSecond: calc('Base') }, [dv('Base', 40), dv('GrowthDuration', 5)]);
    expect(q.values.some((v) => v.derived)).toBe(false);
  });
});

describe('spell labels open sections by their text (re-review 3)', () => {
  it('"<spellPassive>Active:" opens active, "<spellPassive>Mantle Stance:" opens nothing, a Passive label opens passive', () => {
    const t = parseTooltip('<spellPassive>Active:</spellPassive> deals {{ a }}.');
    expect(t[0]!.section).toBe('active');
    const u = parseTooltip('<spellPassive>Mantle Stance:</spellPassive> grants {{ s }}.');
    expect(u[0]!.section).toBeNull();
    const f = parseTooltip('<spellPassive>Passive</spellPassive>: bleeds {{ p }}.');
    expect(f[0]!.section).toBe('passive');
  });
});

describe('weak windows rejected (re-review 5)', () => {
  function mini3(tooltip: string, dataValues: Json[]): Ability {
    const path = 'Characters/T/Spells/TQAbility/TQ';
    const cd: Json = {
      'Characters/T/CharacterRecords/Root': { spells: [path], mAbilities: [] },
      [path]: { mSpell: { DataValues: dataValues, mSpellCalculations: { TotalDamage: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'NamedDataValueCalculationPart', mDataValue: 'Base' }] } }, cooldownTime: [0, 10, 10, 10, 10, 10, 10] } },
    };
    const dd: Json = { partype: 'Mana', spells: [{ id: 'TQ', name: 'Q', tooltip, maxrank: 5, cooldown: [10], cost: [0], resource: 'No Cost', costType: 'No Cost', image: { full: 'q.png' } }], passive: { name: 'p', description: '', image: { full: 'p.png' } } };
    return buildChampionAbilities({ championId: 'T', version: '1', patchFolder: 'x', dd, cd }).abilities.find((a) => a.id === 'TQ')!;
  }
  const dv = (name: string, v: number): Json => ({ name, values: [0, v, v, v, v, v, v] });
  const overOf = (q: Ability): string | undefined => q.values.find((v) => v.id === 'totaldamage')!.overDuration;

  it('Quinn Q: a vision duration before "and dealing" is not a damage window', () => {
    expect(overOf(mini3('Quinn throws a spear, reducing vision for {{ visionreductionduration }} seconds and dealing <physicalDamage>{{ totaldamage }} physical damage</physicalDamage>.', [dv('Base', 50), dv('VisionReductionDuration', 2)]))).toBeUndefined();
  });
  it('Camille E: an attack speed duration is not a damage window', () => {
    expect(overOf(mini3('Camille gains attack speed for {{ asduration }} seconds, dealing <physicalDamage>{{ totaldamage }} physical damage</physicalDamage>.', [dv('Base', 50), dv('ASDuration', 5)]))).toBeUndefined();
  });
  it('"verb for N seconds, dealing" with another effect word before "for" is not a window; a neutral verb is', () => {
    expect(overOf(mini3('Grants a shield for {{ pduration }} seconds, dealing <physicalDamage>{{ totaldamage }} physical damage</physicalDamage>.', [dv('Base', 50), dv('PDuration', 3)]))).toBeUndefined();
    expect(overOf(mini3('Spins for {{ pduration }} seconds, dealing <physicalDamage>{{ totaldamage }} physical damage</physicalDamage>.', [dv('Base', 50), dv('PDuration', 3)]))).toBe('pduration');
  });
  it('MasterYi E: "attacks deal an additional damage for N seconds" is an on-hit buff, not a window', () => {
    expect(overOf(mini3('His attacks deal an additional <trueDamage>{{ totaldamage }} true damage</trueDamage> for {{ duration }} seconds.', [dv('Base', 20), dv('Duration', 5)]))).toBeUndefined();
  });
  it('a debuff duration after "over" (Teemo R) is a window; a slow or leash duration is not; growth never is', () => {
    expect(overOf(mini3('The traps deal <magicDamage>{{ totaldamage }} magic damage</magicDamage> over {{ debuffduration }} seconds.', [dv('Base', 50), dv('DebuffDuration', 4)]))).toBe('debuffduration');
    expect(overOf(mini3('Enemies are slowed, taking <magicDamage>{{ totaldamage }} magic damage</magicDamage> over {{ slowduration }} seconds.', [dv('Base', 50), dv('SlowDuration', 4)]))).toBeUndefined();
    expect(overOf(mini3('The tether deals <magicDamage>{{ totaldamage }} magic damage</magicDamage> over {{ leashduration }} seconds.', [dv('Base', 50), dv('LeashDuration', 2)]))).toBeUndefined();
    expect(overOf(mini3('The storm deals <magicDamage>{{ totaldamage }} magic damage</magicDamage> over {{ growthduration }} seconds.', [dv('Base', 50), dv('GrowthDuration', 5)]))).toBeUndefined();
  });
});
