import { describe, expect, it } from 'vitest';
import type { Champion, Item } from '../types';
import { buildChampionAbilities } from './abilityParser';
import { rumbleFixture, annieFixture } from './abilityFixtures';
import { abilityBuffContribution, applyAbilityBuffs } from './abilityBuffs';
import { buffKey } from './abilityView';
import { calculateBuild } from './build';
import type { AbilityContext } from './abilities';
import { emptyStats } from './stats';

const rumble = buildChampionAbilities({ championId: 'Rumble', version: '1', patchFolder: '16.23', dd: rumbleFixture.dd, cd: rumbleFixture.cd });
const annie = buildChampionAbilities({ championId: 'Annie', version: '1', patchFolder: '16.23', dd: annieFixture.dd, cd: annieFixture.cd });
const champion: Champion = {
  id: 'Rumble', key: '68', name: 'Rumble', title: '', tags: [], image: 'Rumble.png',
  stats: {
    base: { hp: 600, mana: 100, hpRegen: 1, manaRegen: 1, armor: 30, magicResist: 30, attackDamage: 60, attackSpeed: 0.7, moveSpeed: 345, attackRange: 125, critChance: 0 },
    perLevel: { hp: 100, mana: 0, hpRegen: 0, manaRegen: 0, armor: 4, magicResist: 1.3, attackDamage: 3, attackSpeed: 0.02 },
  },
};
const result = calculateBuild(champion, 9, [] as Item[]);
const ctx: AbilityContext = { base: result.base, total: result.total, level: 9, attackSpeed: result.attackSpeed };

describe('abilityBuffContribution', () => {
  const w = rumble.abilities.find((a) => a.slot === 'W')!;
  const ms = w.values.find((v) => v.kind === 'buff' && v.buffStat === 'moveSpeedPercent')!;
  it('is empty without checked buffs', () => {
    const c = abilityBuffContribution(rumble.abilities, { W: 3 }, ctx, new Set());
    expect(Object.values(c).every((x) => x === 0)).toBe(true);
  });
  it('adds only the checked buffs at the rank of the slot', () => {
    const c = abilityBuffContribution(rumble.abilities, { Q: 1, W: 3 }, ctx, new Set([buffKey(w, ms)]));
    expect(c.moveSpeedPercent).toBeCloseTo(0.2, 5);
    expect(c.attackDamage).toBe(0);
  });
  it('rank 0 gives nothing', () => {
    const c = abilityBuffContribution(rumble.abilities, { W: 0 }, ctx, new Set([buffKey(w, ms)]));
    expect(c.moveSpeedPercent).toBe(0);
  });
  it('ignores keys of abilities that are not there', () => {
    const c = abilityBuffContribution(annie.abilities, { Q: 1 }, ctx, new Set(['nope|x']));
    expect(Object.values(c).every((x) => x === 0)).toBe(true);
  });
});

describe('duplicate value ids', () => {
  const w = rumble.abilities.find((a) => a.slot === 'W')!;
  const ms = w.values.find((v) => v.kind === 'buff' && v.buffStat === 'moveSpeedPercent')!;
  const other = { ...ms, buffStat: 'attackRange' as const, expr: { t: 'num' as const, v: 50 } };
  const dup = { ...w, values: [ms, other] };
  it('keys differ and only the ticked value is added', () => {
    expect(buffKey(dup, ms)).not.toBe(buffKey(dup, other));
    const c = abilityBuffContribution([dup], { W: 3 }, ctx, new Set([buffKey(dup, other)]));
    expect(c.attackRange).toBe(50);
    expect(c.moveSpeedPercent).toBe(0);
  });
});

describe('applyAbilityBuffs', () => {
  it('without contribution changes nothing', () => {
    const r = applyAbilityBuffs(result, emptyStats());
    expect(r.total.moveSpeed).toBeCloseTo(result.total.moveSpeed, 6);
    expect(r.attackSpeed).toBeCloseTo(result.attackSpeed, 6);
  });
  it('percent move speed is applied to the flat sum', () => {
    const r = applyAbilityBuffs(result, { ...emptyStats(), moveSpeedPercent: 0.2 });
    expect(r.total.moveSpeed).toBeGreaterThan(result.total.moveSpeed);
    expect(r.buff.moveSpeed).toBeCloseTo(r.total.moveSpeed - result.total.moveSpeed, 6);
    expect(r.total.moveSpeedPercent).toBeCloseTo(0.2, 6);
  });
  it('soft-caps move speed', () => {
    const r = applyAbilityBuffs(result, { ...emptyStats(), moveSpeed: 300 });
    expect(r.total.moveSpeed).toBeLessThan(345 + 300);
  });
  it('bonus attack speed raises attacks per second', () => {
    const r = applyAbilityBuffs(result, { ...emptyStats(), bonusAttackSpeed: 0.5 });
    expect(r.attackSpeed).toBeGreaterThan(result.attackSpeed);
    expect(r.attackSpeedDelta).toBeCloseTo(r.attackSpeed - result.attackSpeed, 9);
    expect(r.total.attackDamage).toBe(result.total.attackDamage);
  });
});
