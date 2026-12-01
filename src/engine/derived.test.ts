import { describe, expect, it } from 'vitest';
import { autoAttackDps, damageMultiplier, damageReduction, effectiveHp } from './derived';

describe('effectiveHp', () => {
  it('equals HP at 0 resist', () => expect(effectiveHp(1000, 0)).toBe(1000));
  it('doubles at 100 resist', () => expect(effectiveHp(1000, 100)).toBeCloseTo(2000));
  it('matches HP * (1 + resist/100) for positive resist', () => {
    expect(effectiveHp(2000, 75)).toBeCloseTo(2000 * 1.75);
  });
  it('handles negative resist (-100 -> 1.5x damage)', () => {
    expect(effectiveHp(1000, -100)).toBeCloseTo(1000 / 1.5);
  });
  it('handles negative resist (-50 -> 1.333x damage)', () => {
    expect(damageMultiplier(-50)).toBeCloseTo(2 - 100 / 150);
    expect(effectiveHp(1000, -50)).toBeCloseTo(750);
  });
  it('is continuous at 0', () => {
    expect(effectiveHp(1000, -0.0001)).toBeCloseTo(1000, 1);
  });
});

describe('damageReduction', () => {
  it('is 0 at 0 resist', () => expect(damageReduction(0)).toBe(0));
  it('is resist / (100 + resist)', () => {
    expect(damageReduction(100)).toBeCloseTo(0.5);
    expect(damageReduction(60)).toBeCloseTo(60 / 160);
  });
  it('is negative for negative resist', () => expect(damageReduction(-100)).toBeCloseTo(-0.5));
});

describe('autoAttackDps', () => {
  it('is AD * AS without crit', () => expect(autoAttackDps(100, 2, 0)).toBeCloseTo(200));
  it('applies average crit damage (1.75 default)', () => {
    expect(autoAttackDps(100, 1, 0.5)).toBeCloseTo(100 * (1 + 0.5 * 0.75));
  });
  it('caps crit chance at 100 %', () => {
    expect(autoAttackDps(100, 1, 1.5)).toBeCloseTo(175);
  });
  it('uses a custom crit damage multiplier', () => {
    expect(autoAttackDps(100, 1, 1, 2.05)).toBeCloseTo(205);
  });
});
