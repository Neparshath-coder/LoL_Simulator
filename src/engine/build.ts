import type { Champion, Item, StatBlock } from '../types';
import { attackSpeed, championStatsAtLevel, clampLevel } from './champion';
import { autoAttackDps, damageReduction, effectiveHp } from './derived';
import { applyMoveSpeedSoftCap } from './moveSpeed';
import { sumItemStats, totalGold } from './items';
import { addStats } from './stats';

export interface BuildResult {
  level: number;
  /** Champion at level, no items. */
  base: StatBlock;
  /** Sum of the items' stats. */
  items: StatBlock;
  /**
   * Final stats. Differences from base+items: moveSpeed = soft-capped (base+flat)*(1+percent),
   * hpRegen/manaRegen include the base-regen percent bonuses. All other keys are sums.
   */
  total: StatBlock;
  /** Move speed before the soft caps. */
  moveSpeedUncapped: number;
  baseAttackSpeed: number;
  /** Final attacks per second (capped). */
  attackSpeed: number;
  attackSpeedUncapped: number;
  derived: {
    ehpPhysical: number;
    ehpMagic: number;
    damageReductionPhysical: number;
    damageReductionMagic: number;
    autoAttackDps: number;
  };
  totalGold: number;
}

export function calculateBuild(champion: Champion, level: number, items: ReadonlyArray<Item>): BuildResult {
  const lvl = clampLevel(level);
  const base = championStatsAtLevel(champion, lvl);
  const fromItems = sumItemStats(items);
  const total = addStats(base, fromItems);

  const moveSpeedUncapped = (base.moveSpeed + fromItems.moveSpeed) * (1 + fromItems.moveSpeedPercent);
  total.moveSpeed = applyMoveSpeedSoftCap(moveSpeedUncapped);
  total.hpRegen = base.hpRegen * (1 + fromItems.baseHpRegenPercent) + fromItems.hpRegen;
  total.manaRegen = base.manaRegen * (1 + fromItems.baseManaRegenPercent) + fromItems.manaRegen;

  const baseAS = champion.stats.base.attackSpeed;
  const asUncapped = baseAS * (1 + total.bonusAttackSpeed);
  const as = attackSpeed(baseAS, total.bonusAttackSpeed);

  return {
    level: lvl,
    base,
    items: fromItems,
    total,
    moveSpeedUncapped,
    baseAttackSpeed: baseAS,
    attackSpeed: as,
    attackSpeedUncapped: asUncapped,
    derived: {
      ehpPhysical: effectiveHp(total.hp, total.armor),
      ehpMagic: effectiveHp(total.hp, total.magicResist),
      damageReductionPhysical: damageReduction(total.armor),
      damageReductionMagic: damageReduction(total.magicResist),
      autoAttackDps: autoAttackDps(total.attackDamage, as, total.critChance, total.critDamage),
    },
    totalGold: totalGold(items),
  };
}
