/**
 * Self-buffs of abilities as a stat contribution on top of a finished build ("From abilities" column). Pure.
 * The ability numbers are evaluated with the stats WITHOUT these buffs (no feedback loop); the buffs are added afterwards.
 */
import type { Ability, StatBlock } from '../types';
import { buffStats, type AbilityContext } from './abilities';
import { ATTACK_SPEED_CAP, attackSpeed } from './champion';
import type { BuildResult } from './build';
import { applyMoveSpeedSoftCap } from './moveSpeed';
import { addStats, emptyStats } from './stats';
import { buffKey, type RankedSlot } from './abilityView';

/**
 * Sum of the checked self-buffs. `checked` holds `buffKey(ability, value)` entries; `ranks` is the rank per slot (passives use rank 1).
 */
export function abilityBuffContribution(
  abilities: ReadonlyArray<Ability>,
  ranks: Readonly<Partial<Record<RankedSlot, number>>>,
  ctx: AbilityContext,
  checked: ReadonlySet<string>,
): StatBlock {
  let sum = emptyStats();
  if (checked.size === 0) return sum;
  for (const a of abilities) {
    const rank = a.slot === 'P' ? 1 : ranks[a.slot] ?? 0;
    // One value at a time: value ids can repeat inside an ability, the key (with the index) tells them apart.
    for (const v of a.values) {
      if (checked.has(buffKey(a, v))) sum = addStats(sum, buffStats({ ...a, values: [v] }, rank, ctx));
    }
  }
  return sum;
}

export interface BuildWithAbilityBuffs {
  /** What the buffs add to each stat; move speed holds the real change after the soft caps. */
  buff: StatBlock;
  /** Final stats with the buffs. */
  total: StatBlock;
  /** Attacks per second (capped) with the buffs. */
  attackSpeed: number;
  /** attackSpeed with the buffs minus the build's attackSpeed. */
  attackSpeedDelta: number;
}

/** Adds a buff contribution to a build result. Move speed is recomputed with its soft caps, attack speed with its cap. */
export function applyAbilityBuffs(result: BuildResult, contribution: StatBlock): BuildWithAbilityBuffs {
  const total = addStats(result.total, contribution);
  // total.moveSpeed is the capped value: rebuild it from the flat parts and the percent sum.
  const flat = result.base.moveSpeed + result.items.moveSpeed + result.runes.moveSpeed + result.stacks.moveSpeed + result.role.moveSpeed;
  const ms = applyMoveSpeedSoftCap((flat + contribution.moveSpeed) * (1 + result.total.moveSpeedPercent + contribution.moveSpeedPercent));
  total.moveSpeed = ms;
  const buff = { ...contribution, moveSpeed: ms - result.total.moveSpeed };
  const as = attackSpeed(result.baseAttackSpeed, total.bonusAttackSpeed, ATTACK_SPEED_CAP, result.attackSpeedRatio);
  return { buff, total, attackSpeed: as, attackSpeedDelta: as - result.attackSpeed };
}
