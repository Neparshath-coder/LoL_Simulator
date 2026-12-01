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
 * Final attacks per second: baseAS * (1 + bonus), capped.
 * Approximation: the champion-specific attack speed ratio is not in Data Dragon,
 * so base AS is used as the ratio (see features/champion-stats.md).
 */
export function attackSpeed(baseAS: number, bonusFraction: number, cap = ATTACK_SPEED_CAP): number {
  return Math.min(cap, baseAS * (1 + bonusFraction));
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
