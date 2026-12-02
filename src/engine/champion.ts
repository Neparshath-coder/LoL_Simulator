import type { Champion, StatBlock } from '../types';
import { emptyStats } from './stats';

export const MAX_LEVEL = 18;
export const MIN_LEVEL = 1;
/** Highest level the growth formula is evaluated at (Top role quest raises the cap to 20). */
export const ABSOLUTE_MAX_LEVEL = 20;
/** Default attack speed cap (attacks per second). */
export const ATTACK_SPEED_CAP = 2.5;
/** Base critical strike damage multiplier (175 %). */
export const BASE_CRIT_DAMAGE = 1.75;

export function clampLevel(level: number, max = MAX_LEVEL): number {
  if (!Number.isFinite(level)) return MIN_LEVEL;
  return Math.min(max, Math.max(MIN_LEVEL, Math.round(level)));
}

/** Official Riot growth factor: (n-1) * (0.7025 + 0.0175 * (n-1)). */
export function levelFactor(level: number): number {
  const n = clampLevel(level, ABSOLUTE_MAX_LEVEL) - 1;
  return n * (0.7025 + 0.0175 * n);
}

/** stat(n) = base + growth * levelFactor(n). */
export function statAtLevel(base: number, growth: number, level: number): number {
  return base + growth * levelFactor(level);
}

/** Bonus attack speed (fraction) a champion has purely from levelling. */
export function levelAttackSpeedBonus(growthFraction: number, level: number): number {
  return growthFraction * levelFactor(level);
}

/**
 * Final attacks per second: baseAS + ratio * bonus, capped. `ratio` is the champion's attack speed ratio
 * (Community Dragon); without it base AS is used (the old approximation, identical to baseAS * (1 + bonus)).
 */
export function attackSpeed(baseAS: number, bonusFraction: number, cap = ATTACK_SPEED_CAP, ratio = baseAS): number {
  return Math.min(cap, baseAS + ratio * bonusFraction);
}

/** The attack speed ratio of a champion: the Community Dragon value when known, else its base attack speed. */
export function attackSpeedRatioOf(champion: Champion): number {
  const r = champion.stats.base.attackSpeedRatio;
  return typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : champion.stats.base.attackSpeed;
}

/** Champion numbers Data Dragon lacks or reports as 0 (from Community Dragon). */
export interface ChampionStatOverrides {
  attackDamagePerLevel?: number;
  attackSpeedRatio?: number;
}

/** Returns a new champion with the override values applied where they are finite numbers; the input is not changed. */
export function applyChampionStatOverrides(champion: Champion, overrides: ChampionStatOverrides | null | undefined): Champion {
  if (!overrides) return champion;
  const ad = overrides.attackDamagePerLevel;
  const ratio = overrides.attackSpeedRatio;
  const hasAd = typeof ad === 'number' && Number.isFinite(ad);
  const hasRatio = typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0;
  if (!hasAd && !hasRatio) return champion;
  return {
    ...champion,
    stats: {
      base: hasRatio ? { ...champion.stats.base, attackSpeedRatio: ratio } : champion.stats.base,
      perLevel: hasAd ? { ...champion.stats.perLevel, attackDamage: ad } : champion.stats.perLevel,
    },
  };
}

/** Reads the overrides from the Community Dragon character root record (values may be `{ baseValue }` or plain numbers). */
export function parseRootStatOverrides(root: unknown): ChampionStatOverrides {
  const num = (v: unknown): number | undefined => {
    const x = v && typeof v === 'object' ? (v as { baseValue?: unknown }).baseValue : v;
    return typeof x === 'number' && Number.isFinite(x) ? x : undefined;
  };
  const r = (root && typeof root === 'object' ? root : {}) as Record<string, unknown>;
  const out: ChampionStatOverrides = {};
  const ad = num(r.damagePerLevelModifiable);
  const ratio = num(r.attackSpeedRatioModifiable);
  if (ad !== undefined) out.attackDamagePerLevel = ad;
  if (ratio !== undefined && ratio > 0) out.attackSpeedRatio = ratio;
  return out;
}

/** All stats of a champion at a level (no items). `bonusAttackSpeed` is the growth bonus. */
export function championStatsAtLevel(champion: Champion, level: number): StatBlock {
  const { base, perLevel } = champion.stats;
  const s = emptyStats();
  s.hp = statAtLevel(base.hp, perLevel.hp, level);
  s.mana = statAtLevel(base.mana, perLevel.mana, level);
  s.hpRegen = statAtLevel(base.hpRegen, perLevel.hpRegen, level);
  s.manaRegen = statAtLevel(base.manaRegen, perLevel.manaRegen, level);
  s.armor = statAtLevel(base.armor, perLevel.armor, level);
  s.magicResist = statAtLevel(base.magicResist, perLevel.magicResist, level);
  s.attackDamage = statAtLevel(base.attackDamage, perLevel.attackDamage, level);
  s.bonusAttackSpeed = levelAttackSpeedBonus(perLevel.attackSpeed, level);
  s.moveSpeed = base.moveSpeed;
  s.attackRange = base.attackRange;
  s.critChance = base.critChance;
  s.critDamage = BASE_CRIT_DAMAGE;
  return s;
}
