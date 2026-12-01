import { describe, expect, it } from 'vitest';
import {
  attackSpeed, championStatsAtLevel, clampLevel, levelFactor, statAtLevel,
} from './champion';
import { testChampion } from './fixtures';

describe('levelFactor', () => {
  it('is 0 at level 1', () => expect(levelFactor(1)).toBe(0));
  it('matches the official formula at level 18', () => {
    // 17 * (0.7025 + 0.0175 * 17) = 17 * 1.0 = 17
    expect(levelFactor(18)).toBeCloseTo(17, 10);
  });
  it('matches the formula at level 2 and 11', () => {
    expect(levelFactor(2)).toBeCloseTo(0.72, 10);
    expect(levelFactor(11)).toBeCloseTo(10 * (0.7025 + 0.175), 10);
  });
  it('clamps out-of-range levels', () => {
    expect(levelFactor(0)).toBe(0);
    expect(levelFactor(99)).toBe(levelFactor(20));
    expect(clampLevel(NaN)).toBe(1);
  });
});

describe('statAtLevel', () => {
  it('equals base at level 1', () => expect(statAtLevel(650, 114, 1)).toBe(650));
  it('grows by growth * 17 at level 18', () => expect(statAtLevel(650, 114, 18)).toBeCloseTo(650 + 114 * 17, 8));
});

describe('attackSpeed', () => {
  it('applies the bonus as a percentage of base AS', () => {
    expect(attackSpeed(0.7, 0.5)).toBeCloseTo(1.05, 10);
  });
  it('is capped at 2.5', () => {
    expect(attackSpeed(0.7, 10)).toBe(2.5);
  });
  it('supports a custom cap', () => expect(attackSpeed(1, 5, 3)).toBe(3));
});

describe('championStatsAtLevel', () => {
  it('level 1 equals base stats with no AS bonus', () => {
    const s = championStatsAtLevel(testChampion, 1);
    expect(s.hp).toBe(600);
    expect(s.armor).toBe(30);
    expect(s.attackDamage).toBe(60);
    expect(s.bonusAttackSpeed).toBe(0);
    expect(s.critDamage).toBe(1.75);
  });
  it('level 18 applies growth * 17', () => {
    const s = championStatsAtLevel(testChampion, 18);
    expect(s.hp).toBeCloseTo(600 + 100 * 17, 8);
    expect(s.attackDamage).toBeCloseTo(60 + 3 * 17, 8);
    expect(s.bonusAttackSpeed).toBeCloseTo(0.02 * 17, 8);
  });
  it('does not scale move speed, range or crit', () => {
    const s = championStatsAtLevel(testChampion, 18);
    expect(s.moveSpeed).toBe(340);
    expect(s.attackRange).toBe(175);
    expect(s.critChance).toBe(0);
  });
});
