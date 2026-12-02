import { describe, expect, it } from 'vitest';
import {
  calcExpr, containsUnparsed, dataValueExpr, partExpr, rankSeries, statRef, type FormulaScope, type Json,
} from './abilityFormula';
import { evaluateExpr } from './abilities';
import { emptyStats } from './stats';
import type { AbilityContext } from './abilities';
import type { ValueExpr } from '../types';

const ctxAt = (level: number, patch: Partial<AbilityContext> = {}): AbilityContext => ({ base: emptyStats(), total: emptyStats(), level, ...patch });
const run = (e: ValueExpr, rank = 1, level = 1, patch: Partial<AbilityContext> = {}) => evaluateExpr(e, rank, ctxAt(level, patch));

const scopeOf = (spell: Json, rankCount = 5): FormulaScope => ({ spells: [spell], rankCount });

describe('statRef (mStat / mStatFormula enums)', () => {
  it('maps the empirically derived enum values', () => {
    expect(statRef(undefined, undefined)).toBe('abilityPower');
    expect(statRef(0, 2)).toBe('abilityPower');
    expect(statRef(2, undefined)).toBe('attackDamage');
    expect(statRef(2, 1)).toBe('baseAttackDamage');
    expect(statRef(2, 2)).toBe('bonusAttackDamage');
    expect(statRef(12, 2)).toBe('bonusHp');
    expect(statRef(12, undefined)).toBe('maxHp');
    expect(statRef(1, 2)).toBe('bonusArmor');
    expect(statRef(6, 2)).toBe('bonusMagicResist');
    expect(statRef(4, 2)).toBe('bonusAttackSpeed');
    expect(statRef(7, 2)).toBe('bonusMoveSpeed');
    expect(statRef(8, undefined)).toBe('critChance');
    expect(statRef(29, undefined)).toBe('lethality');
  });
  it('returns null for stats that are not understood', () => {
    expect(statRef(16, undefined)).toBeNull();
    expect(statRef(13, undefined)).toBeNull();
    expect(statRef(4, 1)).toBeNull();
  });
});

describe('rankSeries / data values: index convention', () => {
  it('index 0 is rank 0, index 1..N are ranks 1..N', () => {
    const e = rankSeries([35, 80, 125, 170, 215, 260, 305], 5);
    expect(e).toEqual({ t: 'series', by: 'rank', v: [80, 125, 170, 215, 260] });
    expect(run(e, 1)).toBe(80);
    expect(run(e, 5)).toBe(260);
    expect(run(e, 9)).toBe(260); // clamped
    expect(run(e, 0)).toBe(0); // rank below 1 is not clamped to rank 1
  });
  it('collapses constant arrays and keeps only the ranks of the ability (R: 3)', () => {
    expect(rankSeries([0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8], 5)).toEqual({ t: 'series', by: 'rank', v: [0.8] });
    expect(rankSeries([0, 150, 275, 400, 400, 400, 400], 3)).toEqual({ t: 'series', by: 'rank', v: [150, 275, 400] });
  });
  it('flags data values without numbers as unparsed', () => {
    const scope = scopeOf({ DataValues: [{ name: 'Empty' }] });
    expect(containsUnparsed(dataValueExpr(scope, 'Empty'))).toBe(true);
    expect(containsUnparsed(dataValueExpr(scope, 'Missing'))).toBe(true);
  });
});

describe('formula parts', () => {
  const spell: Json = {
    DataValues: [
      { name: 'BaseDamage', values: [0, 80, 125, 170, 215, 260, 0] },
      { name: 'APRatio', values: [0, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8] },
      { name: 'Bonus', values: [0, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7] },
    ],
    mEffectAmount: [{ value: [0, 10, 25, 40, 55, 70, 85] }],
    mSpellCalculations: {
      Total: {
        __type: 'GameCalculation',
        mFormulaParts: [
          { __type: 'NamedDataValueCalculationPart', mDataValue: 'BaseDamage' },
          { __type: 'StatByNamedDataValueCalculationPart', mDataValue: 'APRatio' },
          { __type: 'StatByCoefficientCalculationPart', mCoefficient: 0.5, mStat: 2, mStatFormula: 2 },
        ],
      },
      Modified: {
        __type: 'GameCalculationModified',
        mModifiedGameCalculation: 'Total',
        mMultiplier: { __type: 'SumOfSubPartsCalculationPart', mSubparts: [{ __type: 'NumberCalculationPart', mNumber: 1 }, { __type: 'NamedDataValueCalculationPart', mDataValue: 'Bonus' }] },
      },
      WithMultiplier: {
        __type: 'GameCalculation',
        mFormulaParts: [{ __type: 'NumberCalculationPart', mNumber: 10 }],
        mMultiplier: { __type: 'NumberCalculationPart', mNumber: 3 },
      },
      Ref: { __type: 'GameCalculationModified', mModifiedGameCalculation: 'Total', mMultiplier: { __type: '{f3cbe7b2}', mSpellCalculationKey: 'WithMultiplier' } },
      Effect: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'EffectValueCalculationPart', mEffectIndex: 1 }, { __type: 'StatByCoefficientCalculationPart', mCoefficient: 0.55 }] },
      Clamped: {
        __type: 'GameCalculation',
        mFormulaParts: [{ __type: 'ClampSubPartsCalculationPart', mFloor: 1, mCeiling: 2, mSubparts: [{ __type: 'StatByCoefficientCalculationPart', mCoefficient: 1, mStat: 4, mStatFormula: 2 }, { __type: 'NumberCalculationPart', mNumber: 1 }] }],
      },
      Product: {
        __type: 'GameCalculation',
        mFormulaParts: [{ __type: 'ProductOfSubPartsCalculationPart', mPart1: { __type: 'NumberCalculationPart', mNumber: 4 }, mPart2: { __type: 'NamedDataValueCalculationPart', mDataValue: 'APRatio' } }],
      },
      Breakpoints: {
        __type: 'GameCalculation',
        mFormulaParts: [{
          __type: 'ByCharLevelBreakpointsCalculationPart', mLevel1Value: 50,
          mBreakpoints: [{ mLevel: 3, mAdditionalBonusAtThisLevel: 15 }, { mLevel: 5, mAdditionalBonusAtThisLevel: 15 }],
        }],
      },
      PerLevelBreakpoints: {
        __type: 'GameCalculation',
        mFormulaParts: [{ __type: 'ByCharLevelBreakpointsCalculationPart', mLevel1Value: 10, mInitialBonusPerLevel: 2, mBreakpoints: [{ mLevel: 4, mBonusPerLevelAtAndAfter: 5 }] }],
      },
      Interp: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'ByCharLevelInterpolationCalculationPart', mStartValue: 22, mEndValue: 5 }] },
      LevelFormula: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'ByCharLevelFormulaCalculationPart', values: [0, 68, 72, 77] }] },
      Hashed: { __type: 'GameCalculation', mFormulaParts: [{ __type: '{deadbeef}', foo: 1 }] },
      Stacks: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'BuffCounterByNamedDataValueCalculationPart', mBuffName: '{abc}', mDataValue: 'Bonus' }] },
      Cond: { __type: 'GameCalculationConditional', mDefaultGameCalculation: 'Total' },
      CondNoDefault: { __type: 'GameCalculationConditional', mConditionalGameCalculation: 'Total' },
      Resource: { __type: 'GameCalculation', mFormulaParts: [{ __type: 'AbilityResourceByCoefficientCalculationPart', mCoefficient: 0.02 }] },
    },
  };
  const scope = scopeOf(spell);
  const stats = (patch: Partial<ReturnType<typeof emptyStats>>) => ({ total: { ...emptyStats(), ...patch }, base: emptyStats() });

  it('sums named values and stat ratios (AP is the default stat, bonus AD is mStat 2 / formula 2)', () => {
    const e = calcExpr(scope, 'Total');
    expect(run(e, 3, 1, stats({ abilityPower: 100, attackDamage: 40 }))).toBeCloseTo(170 + 80 + 20, 6);
  });
  it('multiplies by mMultiplier / Modified calculations / referenced calculations', () => {
    expect(run(calcExpr(scope, 'Modified'), 1, 1, stats({ abilityPower: 0 }))).toBeCloseTo(80 * 1.2, 6);
    expect(run(calcExpr(scope, 'WithMultiplier'))).toBe(30);
    expect(run(calcExpr(scope, 'Ref'), 1, 1, stats({}))).toBeCloseTo(80 * 30, 6);
  });
  it('resolves effect values, products, clamps, level breakpoints, interpolation and level formulas', () => {
    expect(run(calcExpr(scope, 'Effect'), 3)).toBe(40);
    expect(run(calcExpr(scope, 'Product'), 1)).toBeCloseTo(3.2, 6);
    expect(run(calcExpr(scope, 'Clamped'), 1, 1, stats({ bonusAttackSpeed: 5 }))).toBe(2); // ceiling
    expect(run(calcExpr(scope, 'Clamped'), 1, 1, stats({}))).toBe(1); // floor
    const bp = calcExpr(scope, 'Breakpoints');
    expect([1, 2, 3, 4, 5, 18].map((l) => run(bp, 1, l))).toEqual([50, 50, 65, 65, 80, 80]);
    const pl = calcExpr(scope, 'PerLevelBreakpoints');
    expect([1, 2, 3, 4, 5].map((l) => run(pl, 1, l))).toEqual([10, 12, 14, 19, 24]);
    const interp = calcExpr(scope, 'Interp');
    expect(run(interp, 1, 1)).toBe(22);
    expect(run(interp, 1, 18)).toBe(5);
    expect(run(interp, 1, 10)).toBeCloseTo(22 + (5 - 22) * (9 / 17), 6);
    const lf = calcExpr(scope, 'LevelFormula');
    expect([1, 2, 3].map((l) => run(lf, 1, l))).toEqual([68, 72, 77]); // index = champion level
  });
  it('uses the stack counter and the ability resource as a stat', () => {
    expect(run(calcExpr(scope, 'Stacks'), 2, 1, { stacks: 3 })).toBeCloseTo(0.3 * 3, 6);
    expect(run(calcExpr(scope, 'Resource'), 1, 1, stats({ mana: 1000 }))).toBeCloseTo(20, 6);
  });
  it('keeps unknown / hashed parts as unparsed (evaluates to 0) and follows default conditions', () => {
    expect(containsUnparsed(calcExpr(scope, 'Hashed'))).toBe(true);
    expect(run(calcExpr(scope, 'Hashed'))).toBe(0);
    expect(containsUnparsed(calcExpr(scope, 'Cond'))).toBe(false);
    expect(containsUnparsed(calcExpr(scope, 'CondNoDefault'))).toBe(true);
    expect(containsUnparsed(calcExpr(scope, 'DoesNotExist'))).toBe(true);
  });
  it('flags a stat part without a coefficient and a stat it does not know', () => {
    expect(containsUnparsed(partExpr({ __type: 'StatByCoefficientCalculationPart' }, scope, new Set()))).toBe(true);
    expect(containsUnparsed(partExpr({ __type: 'StatByCoefficientCalculationPart', mCoefficient: 1, mStat: 16 }, scope, new Set()))).toBe(true);
  });
});
