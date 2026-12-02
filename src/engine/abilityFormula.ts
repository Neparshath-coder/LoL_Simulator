/**
 * Community Dragon `mSpellCalculations` / `DataValues` -> `ValueExpr` (pure, no React / fetch).
 *
 * Raw Community Dragon JSON is loosely typed on purpose (`Json`): the files contain hundreds of
 * hashed, undocumented keys and we only touch the ones listed here.
 */
import type { AbilityStatRef, ValueExpr } from '../types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

/** Highest champion level the per-level series cover (levels above clamp to the last entry). */
export const SERIES_LEVELS = 18;

/**
 * `mStat` / `mStatFormula` enums of Community Dragon (undocumented, derived EMPIRICALLY from the data of all champions
 * by comparing the scaled ability numbers with their Data Dragon tooltip text / known wiki ratios):
 *
 *   mStat       0 (or missing) = ability power (there is no "bonus AP")
 *               1 = armor            2 = attack damage        4 = attack speed
 *               6 = magic resist     7 = move speed           8 = critical strike chance (fraction)
 *               9 = critical damage multiplier (1.75 base)    10 = ability haste (inferred, Jhin E ammo recharge)
 *               12 = max health      18 = life steal (inferred, Ambessa R)   29 = lethality (Pyke R)
 *               31 = attack range (Urgot)
 *               13, 14, 15, 16 = not understood (Kindred W, Zac costs, Ekko W, Olaf W): the part is flagged unparsed
 *   mStatFormula  missing = total stat, 1 = base stat (level, no items), 2 = bonus stat (total - base)
 *
 * mStatFormula is ignored for AP, crit chance, lethality, range, haste and life steal.
 */
export function statRef(mStat: number | undefined, formula: number | undefined): AbilityStatRef | null {
  const pick = (total: AbilityStatRef, base: AbilityStatRef | null, bonus: AbilityStatRef | null): AbilityStatRef | null =>
    formula === 1 ? base : formula === 2 ? bonus : total;
  switch (mStat ?? 0) {
    case 0: return 'abilityPower';
    case 1: return pick('armor', 'baseArmor', 'bonusArmor');
    case 2: return pick('attackDamage', 'baseAttackDamage', 'bonusAttackDamage');
    case 4: return pick('attackSpeed', null, 'bonusAttackSpeed');
    case 6: return pick('magicResist', 'baseMagicResist', 'bonusMagicResist');
    case 7: return pick('moveSpeed', 'baseMoveSpeed', 'bonusMoveSpeed');
    case 8: return 'critChance';
    case 9: return pick('critDamage', null, 'bonusCritDamage');
    case 10: return 'abilityHaste';
    case 12: return pick('maxHp', 'baseHp', 'bonusHp');
    case 18: return 'lifeSteal';
    case 29: return 'lethality';
    case 31: return 'attackRange';
    default: return null;
  }
}

export interface FormulaScope {
  /** `mSpell` objects searched for data values and calculations, most specific first. */
  spells: Json[];
  /** Number of ranks kept from per-rank arrays (index 1..rankCount of the raw arrays). */
  rankCount: number;
}

const num = (v: number): ValueExpr => ({ t: 'num', v });
const unparsed = (why: string, raw?: unknown): ValueExpr => ({ t: 'unparsed', why, raw });

export function sumExpr(args: ValueExpr[]): ValueExpr {
  const flat: ValueExpr[] = [];
  for (const a of args) {
    if (a.t === 'sum') flat.push(...a.args);
    else flat.push(a);
  }
  if (flat.length === 0) return num(0);
  return flat.length === 1 ? flat[0]! : { t: 'sum', args: flat };
}

export function prodExpr(args: ValueExpr[]): ValueExpr {
  const flat: ValueExpr[] = [];
  for (const a of args) {
    if (a.t === 'prod') flat.push(...a.args);
    else if (a.t === 'num' && a.v === 1) continue;
    else flat.push(a);
  }
  if (flat.length === 0) return num(1);
  return flat.length === 1 ? flat[0]! : { t: 'prod', args: flat };
}

/** Collapses an array whose entries are all equal to one entry. */
function collapse(values: number[]): number[] {
  if (values.length > 1 && values.every((v) => Math.abs(v - values[0]!) < 1e-9)) return [values[0]!];
  return values;
}

/** Per-rank series from a raw 7-entry array (index 0 = rank 0, index 1..N = rank 1..N). */
export function rankSeries(raw: unknown, rankCount: number): ValueExpr {
  if (!Array.isArray(raw) || raw.length === 0 || raw.some((v) => typeof v !== 'number')) return unparsed('not a number array', raw);
  const slice = (raw as number[]).slice(1, 1 + rankCount);
  return { t: 'series', by: 'rank', v: collapse(slice.length > 0 ? slice : [(raw as number[])[0]!]) };
}

function levelSeries(fn: (level: number) => number): ValueExpr {
  const v: number[] = [];
  for (let l = 1; l <= SERIES_LEVELS; l++) v.push(fn(l));
  return { t: 'series', by: 'level', v: collapse(v) };
}

export function findCaseInsensitive<T>(map: Record<string, T> | undefined, name: string): T | undefined {
  if (!map) return undefined;
  if (name in map) return map[name];
  const lower = name.toLowerCase();
  for (const k of Object.keys(map)) if (k.toLowerCase() === lower) return map[k];
  return undefined;
}

export function findDataValue(scope: FormulaScope, name: string): Json | undefined {
  const lower = name.toLowerCase();
  for (const s of scope.spells) {
    const hit = (s?.DataValues as Json[] | undefined)?.find((d) => typeof d?.name === 'string' && d.name.toLowerCase() === lower);
    if (hit) return hit;
  }
  return undefined;
}

export function findCalculation(scope: FormulaScope, name: string): { calc: Json; spell: Json } | undefined {
  for (const s of scope.spells) {
    const calc = findCaseInsensitive<Json>(s?.mSpellCalculations, name);
    if (calc) return { calc, spell: s };
  }
  return undefined;
}

export function dataValueExpr(scope: FormulaScope, name: string): ValueExpr {
  const dv = findDataValue(scope, name);
  if (!dv) return unparsed(`missing data value ${name}`);
  if (!dv.values) return unparsed(`data value ${name} has no values`, dv);
  return rankSeries(dv.values, scope.rankCount);
}

/** A data value that is constant over ranks (index 1), as a number. */
function scalarData(scope: FormulaScope, name: unknown): number | undefined {
  if (typeof name !== 'string') return undefined;
  const dv = findDataValue(scope, name);
  const v = (dv?.values as number[] | undefined)?.[1];
  return typeof v === 'number' ? v : undefined;
}

function statExpr(mStat: number | undefined, mStatFormula: number | undefined, raw: unknown): ValueExpr {
  const ref = statRef(mStat, mStatFormula);
  return ref ? { t: 'stat', stat: ref } : unparsed(`unknown mStat ${mStat}`, raw);
}

export function containsStat(e: ValueExpr): boolean {
  switch (e.t) {
    case 'stat': case 'targetHp': return true;
    case 'sum': case 'prod': return e.args.some(containsStat);
    case 'clamp': return containsStat(e.arg);
    default: return false;
  }
}

export function containsUnparsed(e: ValueExpr): boolean {
  switch (e.t) {
    case 'unparsed': return true;
    case 'sum': case 'prod': return e.args.some(containsUnparsed);
    case 'clamp': return containsUnparsed(e.arg);
    default: return false;
  }
}

/** The first unparsed node (for the raw display / `note`). */
export function firstUnparsed(e: ValueExpr): Extract<ValueExpr, { t: 'unparsed' }> | null {
  switch (e.t) {
    case 'unparsed': return e;
    case 'sum': case 'prod':
      for (const a of e.args) { const f = firstUnparsed(a); if (f) return f; }
      return null;
    case 'clamp': return firstUnparsed(e.arg);
    default: return null;
  }
}

/** One formula part -> expression. */
export function partExpr(part: Json, scope: FormulaScope, seen: Set<string>): ValueExpr {
  if (!part || typeof part !== 'object') return unparsed('empty part', part);
  switch (part.__type as string) {
    case 'NumberCalculationPart':
      return typeof part.mNumber === 'number' ? num(part.mNumber) : unparsed('number part without value', part);
    case 'NamedDataValueCalculationPart':
      return dataValueExpr(scope, part.mDataValue);
    case 'StatByNamedDataValueCalculationPart':
      return prodExpr([dataValueExpr(scope, part.mDataValue), statExpr(part.mStat, part.mStatFormula, part)]);
    case 'StatByCoefficientCalculationPart':
      if (typeof part.mCoefficient !== 'number') return unparsed('stat part without coefficient (hashed)', part);
      return prodExpr([num(part.mCoefficient), statExpr(part.mStat, part.mStatFormula, part)]);
    case 'StatBySubPartCalculationPart': {
      // stat x sub part; the sub part may itself contain stats (Katarina R: bonus AD x 0.16 x (1 + 3.125 x bonus AS)), which is not linear.
      const sub = partExpr(part.mSubpart, scope, seen);
      return prodExpr([sub, statExpr(part.mStat, part.mStatFormula, part)]);
    }
    case 'ByCharLevelBreakpointsCalculationPart': {
      const level1 = (part.mLevel1Value as number | undefined) ?? 0;
      const bps = (part.mBreakpoints as Json[] | undefined) ?? [];
      let value = level1;
      let rate = (part.mInitialBonusPerLevel as number | undefined) ?? 0;
      const out: number[] = [value];
      for (let l = 2; l <= SERIES_LEVELS; l++) {
        const bp = bps.find((b) => b.mLevel === l);
        if (typeof bp?.mBonusPerLevelAtAndAfter === 'number') rate = bp.mBonusPerLevelAtAndAfter;
        value += rate + ((bp?.mAdditionalBonusAtThisLevel as number | undefined) ?? 0);
        out.push(value);
      }
      return { t: 'series', by: 'level', v: collapse(out) };
    }
    case 'ByCharLevelInterpolationCalculationPart': {
      // A missing start / end value means 0 (Gnar: only `mEndValue` is given).
      const a = (part.mStartValue as number | undefined) ?? (typeof part.mEndValue === 'number' ? 0 : undefined);
      const b = (part.mEndValue as number | undefined) ?? (typeof part.mStartValue === 'number' ? 0 : undefined);
      if (typeof a !== 'number' || typeof b !== 'number') return unparsed('interpolation without values', part);
      return levelSeries((l) => a + ((b - a) * (l - 1)) / (SERIES_LEVELS - 1));
    }
    case 'ByCharLevelFormulaCalculationPart': {
      const v = part.values as number[] | undefined;
      if (!Array.isArray(v)) return unparsed('level formula without values', part);
      // values[level] (index 0 = level 0).
      return levelSeries((l) => v[Math.min(l, v.length - 1)] ?? 0);
    }
    case 'SumOfSubPartsCalculationPart':
      return sumExpr(((part.mSubparts as Json[]) ?? []).map((p) => partExpr(p, scope, seen)));
    case 'ProductOfSubPartsCalculationPart':
      return prodExpr([partExpr(part.mPart1, scope, seen), partExpr(part.mPart2, scope, seen)]);
    case 'ClampSubPartsCalculationPart':
      return {
        t: 'clamp',
        arg: sumExpr(((part.mSubparts as Json[]) ?? []).map((p) => partExpr(p, scope, seen))),
        min: typeof part.mFloor === 'number' ? part.mFloor : null,
        max: typeof part.mCeiling === 'number' ? part.mCeiling : null,
      };
    case 'EffectValueCalculationPart': {
      const idx = part.mEffectIndex as number;
      for (const s of scope.spells) {
        const amount = (s?.mEffectAmount as Json[] | undefined)?.[idx - 1];
        if (amount?.value) return rankSeries(amount.value, scope.rankCount);
      }
      return unparsed(`missing effect value ${idx}`, part);
    }
    case 'BuffCounterByNamedDataValueCalculationPart':
      return prodExpr([dataValueExpr(scope, part.mDataValue), { t: 'stacks', name: String(part.mBuffName ?? '') }]);
    case 'BuffCounterByCoefficientCalculationPart':
      return prodExpr([num(typeof part.mCoefficient === 'number' ? part.mCoefficient : 1), { t: 'stacks', name: String(part.mBuffName ?? '') }]);
    case 'AbilityResourceByCoefficientCalculationPart':
      return prodExpr([num(typeof part.mCoefficient === 'number' ? part.mCoefficient : 1), { t: 'stat', stat: 'mana' }]);
    case 'CooldownMultiplierCalculationPart':
      return { t: 'cooldownScale' };
    // Hashed type: interpolation between two named data values over the champion levels (Gnar Mega health).
    case '{ee18a47b}': {
      const a = scalarData(scope, part.StartDataValue);
      const b = scalarData(scope, part.EndDataValue);
      if (a === undefined || b === undefined) return unparsed('level interpolation of missing data values', part);
      return levelSeries((l) => a + ((b - a) * (l - 1)) / (SERIES_LEVELS - 1));
    }
    // Hashed type: breakpoints whose numbers are named data values (Akali P, Belveth P).
    case '{4ce08984}': {
      const level1 = scalarData(scope, part['{91d404a5}']);
      const initial = scalarData(scope, part['{bbd778a2}']);
      const bps = (part['{9823b29a}'] as Json[] | undefined) ?? [];
      if (level1 === undefined || initial === undefined) return unparsed('named breakpoints with missing data values', part);
      let value = level1;
      let rate = initial;
      const out: number[] = [value];
      for (let l = 2; l <= SERIES_LEVELS; l++) {
        const bp = bps.find((b) => b.level === l);
        if (bp) {
          const perLevel = scalarData(scope, bp['{b0d8b2ac}']);
          const extra = scalarData(scope, bp['{ae9b464d}']);
          if (perLevel === undefined || extra === undefined) return unparsed('named breakpoints with missing data values', part);
          rate = perLevel;
          value += extra;
        }
        value += rate;
        out.push(value);
      }
      return { t: 'series', by: 'level', v: collapse(out) };
    }
    // Hashed type: "reference to another calculation by key".
    case '{f3cbe7b2}':
      return calcExpr(scope, String(part.mSpellCalculationKey), seen);
    default:
      return unparsed(`unknown part ${String(part.__type)}`, part);
  }
}

/** A named calculation of a spell -> expression. */
export function calcExpr(scope: FormulaScope, name: string, seen: Set<string> = new Set()): ValueExpr {
  const key = name.toLowerCase();
  if (seen.has(key)) return unparsed(`cyclic calculation ${name}`);
  const found = findCalculation(scope, name);
  if (!found) return unparsed(`missing calculation ${name}`);
  const next = new Set(seen).add(key);
  const calc = found.calc;
  switch (calc.__type as string) {
    case 'GameCalculation': {
      const parts = (calc.mFormulaParts as Json[] | undefined) ?? [];
      const body = sumExpr(parts.map((p) => partExpr(p, scope, next)));
      if (calc.mMultiplier) return prodExpr([body, partExpr(calc.mMultiplier, scope, next)]);
      return body;
    }
    case 'GameCalculationModified':
      return prodExpr([calcExpr(scope, String(calc.mModifiedGameCalculation), next), partExpr(calc.mMultiplier, scope, next)]);
    case 'GameCalculationConditional':
      if (typeof calc.mDefaultGameCalculation === 'string') return calcExpr(scope, calc.mDefaultGameCalculation, next);
      return unparsed('conditional calculation without default', calc);
    default:
      return unparsed(`unknown calculation ${String(calc.__type)}`, calc);
  }
}
