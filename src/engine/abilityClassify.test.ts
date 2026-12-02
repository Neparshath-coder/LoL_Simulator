import { describe, expect, it } from 'vitest';
import type { AbilityValue, ValueExpr } from '../types';
import { classifyValue } from './abilityClassify';
import { parseTooltip } from './abilityTooltip';

const series = (v: number[]): ValueExpr => ({ t: 'series', by: 'rank', v });

/** Classifies the first placeholder `id` of a tooltip. */
function classify(tooltip: string, id: string, expr: ValueExpr = series([0.2, 0.3]), calc?: Record<string, unknown>): AbilityValue {
  const tokens = parseTooltip(tooltip).filter((t) => t.name === id);
  return classifyValue({ id, expr, tokens, calc });
}

describe('slow vs. speed buff', () => {
  const garenQ = 'Garen removes all <status>Slowing</status> effects from himself and gains <speed>{{ movementspeedamount*100 }}% Move Speed</speed> for {{ movementspeedduration }} seconds.';
  it('"removes all slowing effects ... gains X% Move Speed" is a move speed buff, not a slow', () => {
    expect(classify(garenQ, 'movementspeedamount')).toMatchObject({ kind: 'buff', buffStat: 'moveSpeedPercent', percent: true });
  });
  it('the duration after "Move Speed for" is a plain duration, not a CC duration', () => {
    expect(classify(garenQ, 'movementspeedduration', series([1.4]))).toMatchObject({ kind: 'duration', seconds: true });
    const urgot = 'Urgot gains <speed>{{ ms*100 }}% Move Speed</speed> for {{ msduration }} seconds and <status>Slows</status> enemies.';
    expect(classify(urgot, 'msduration', series([2]))).toMatchObject({ kind: 'duration' });
  });
  it('"Slowing by X%" is still a slow', () => {
    const t = '<magicDamage>{{ dmg }} magic damage</magicDamage>, <status>Slowing</status> by {{ slowamount }}% for {{ slowduration }} seconds.';
    expect(classify(t, 'slowamount', series([20]))).toMatchObject({ kind: 'slow', percent: true });
    expect(classify(t, 'slowduration', series([2]))).toMatchObject({ kind: 'cc', ccType: 'slow' });
  });
});

describe('shred is never a self buff', () => {
  it('"enemies lose X% Armor" is an enemy debuff without a flat buff stat', () => {
    const v = classify('Enemies lose <scaleArmor>{{ shredamount*100 }}% Armor</scaleArmor> for {{ d }} seconds.', 'shredamount');
    expect(v.kind).toBe('debuff');
    expect(v.target).toBe('enemy');
  });
  it('a percent value is never a buff of a flat stat', () => {
    const v = classify('Garen gains <scaleArmor>{{ armorpercent*100 }}% Armor</scaleArmor>.', 'armorpercent');
    expect(v.kind).toBe('buff');
    expect(v.buffStat).toBeUndefined();
    const flat = classify('Garen gains <scaleArmor>{{ armor }} Armor</scaleArmor>.', 'armor', series([20, 30]));
    expect(flat.buffStat).toBe('armor');
  });
  it('a buff for "the target" is an ally buff', () => {
    expect(classify('Braum grants the target <scaleArmor>{{ armor }} Armor</scaleArmor>.', 'armor', series([20])).target).toBe('ally');
  });
});

describe('damage reduction vs. shield', () => {
  it('"deal X% reduced damage" is damage reduction even when the name says shield', () => {
    const v = classify('The shield makes attackers from the front deal <shield>{{ shieldfacingdramount }}% reduced damage</shield>.', 'shieldfacingdramount', series([35, 40]));
    expect(v.kind).toBe('damageReduction');
  });
});

describe('heal / shield name fallbacks', () => {
  const names = ['shieldcooldown', 'healcooldown', 'healratio', 'shieldpercent', 'healmod', 'shieldduration', 'lifestealpercent', 'vamppercentage', 'healamp'];
  for (const id of names) {
    it(`${id} is not a heal or shield`, () => {
      const v = classifyValue({ id, expr: series([1, 2]), tokens: [] });
      expect(v.kind === 'heal' || v.kind === 'shield').toBe(false);
    });
  }
  it('real heal and shield names still match', () => {
    expect(classifyValue({ id: 'totalhealing', expr: series([50]), tokens: [] }).kind).toBe('heal');
    expect(classifyValue({ id: 'shieldamount', expr: series([50]), tokens: [] }).kind).toBe('shield');
  });
  it('a lifesteal-like percent in a healing tag is not healing (no heal & shield power)', () => {
    const v = classify('Warwick heals for <healing>{{ lifestealpercent*100 }}%</healing> of damage.', 'lifestealpercent');
    expect(v.kind).toBe('other');
  });
});

describe('percent modifiers are not damage', () => {
  it('a bonus percent in a damage tag is an amp (role), not flat damage', () => {
    const v = classify('Deals <physicalDamage>{{ nearestenemybonus*100 }}% bonus damage</physicalDamage> to the nearest enemy.', 'nearestenemybonus', series([0.25]));
    expect(v.kind).toBe('damage');
    expect(v.role).toBe('amp');
  });
  it('damage amp names without a tag (Zed R, Vladimir, Illaoi) and percent per stack are amps', () => {
    for (const id of ['rdamageamp', 'damageamp', 'tentacledamageamp', 'rdamagepercentperhemostack', 'falloffdamage']) {
      const v = classifyValue({ id, expr: series([0.1]), tokens: parseTooltip(`<physicalDamage>{{ ${id}*100 }}%</physicalDamage>`), calc: undefined });
      expect(v.role).toBe('amp');
    }
  });
  it('real damage with stats or flat numbers is not an amp', () => {
    const flat = classify('Deals <magicDamage>{{ basedamage }} magic damage</magicDamage>.', 'basedamage', series([60, 90]));
    expect(flat.role).toBeUndefined();
    const withHp = classify('Deals <magicDamage>{{ healthdamage*100 }}% max Health magic damage</magicDamage>.', 'healthdamage', series([0.06]));
    expect(withHp.role).toBeUndefined();
  });
});
