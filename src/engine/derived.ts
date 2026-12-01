import { BASE_CRIT_DAMAGE } from './champion';

/**
 * Damage taken multiplier for a resistance value.
 * resist >= 0: 100 / (100 + resist). resist < 0: 2 - 100 / (100 - resist).
 */
export function damageMultiplier(resist: number): number {
  return resist >= 0 ? 100 / (100 + resist) : 2 - 100 / (100 - resist);
}

/** Damage reduction as a fraction (0.5 = 50 %). Negative resist gives a negative reduction. */
export function damageReduction(resist: number): number {
  return 1 - damageMultiplier(resist);
}

/** Effective HP against damage of the type the resist applies to. */
export function effectiveHp(hp: number, resist: number): number {
  return hp / damageMultiplier(resist);
}

/** Auto-attack DPS including average crit damage. critChance is a fraction, capped to [0, 1]. */
export function autoAttackDps(
  attackDamage: number,
  attacksPerSecond: number,
  critChance: number,
  critDamage: number = BASE_CRIT_DAMAGE,
): number {
  const chance = Math.min(1, Math.max(0, critChance));
  return attackDamage * attacksPerSecond * (1 + chance * (critDamage - 1));
}
