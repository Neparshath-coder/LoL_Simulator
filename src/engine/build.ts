import type { Champion, Item, Role, RuneTree, StatBlock } from '../types';
import { attackSpeed, championStatsAtLevel, clampLevel } from './champion';
import { autoAttackDps, damageReduction, effectiveHp } from './derived';
import { applyMoveSpeedSoftCap } from './moveSpeed';
import { maxLevelForRole, roleStats } from './roles';
import { sumItemStats, totalGold } from './items';
import { adaptiveType, emptyRunePage, flatRuneStats, shardStats, type RunePage } from './runes';
import { stackStats, type StackEffectLine, type StackInputs } from './stacks';
import { addStats, emptyStats } from './stats';

export interface BuildResult {
  level: number;
  /** Champion at level, no items. */
  base: StatBlock;
  /** Sum of the items' stats. */
  items: StatBlock;
  /** Stat shards and flat stat runes (Revitalize) of the rune page (all zero without a page). */
  runes: StatBlock;
  /** Stacking runes, kill-based items and champion passives (all zero without stacks). */
  stacks: StatBlock;
  /** Active stack effects, for display. */
  stackEffects: StackEffectLine[];
  /** Role quest reward stats (all zero without a role / without stat rewards). */
  role: StatBlock;
  /**
   * Final stats (base + items + runes + stacks + role). Differences from the plain sum: moveSpeed = soft-capped (base+flat)*(1+percent),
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

export interface StacksArg {
  inputs: StackInputs;
  runeTrees: ReadonlyArray<RuneTree>;
}

export interface RoleArg {
  role: Role;
  /** Mid quest bonus (fraction) from Data Dragon, null if unknown. */
  midBonusPercent: number | null;
  /** Jungle: standing in the jungle / river. */
  inJungle: boolean;
}

export function calculateBuild(
  champion: Champion,
  level: number,
  items: ReadonlyArray<Item>,
  runePage?: RunePage,
  stacksArg?: StacksArg,
  roleArg?: RoleArg,
): BuildResult {
  const role: Role = roleArg?.role ?? 'none';
  const lvl = clampLevel(level, maxLevelForRole(role));
  const base = championStatsAtLevel(champion, lvl);
  const fromItems = sumItemStats(items);
  const fromRunes = runePage ? shardStats(runePage.shardIds, lvl, adaptiveType(champion, fromItems)) : emptyStats();
  if (runePage && stacksArg) Object.assign(fromRunes, addStats(fromRunes, flatRuneStats(runePage, stacksArg.runeTrees)));
  const fromStacks = emptyStats();
  let stackEffects: StackEffectLine[] = [];
  if (stacksArg) {
    const r = stackStats(
      champion, lvl, items, runePage ?? emptyRunePage(), stacksArg.runeTrees, stacksArg.inputs,
      adaptiveType(champion, fromItems),
    );
    Object.assign(fromStacks, r.stats);
    stackEffects = r.effects;
    // Rengar: % of all other bonus AD (items + runes + stacks).
    const bonusAd = fromItems.attackDamage + fromRunes.attackDamage + fromStacks.attackDamage;
    fromStacks.attackDamage += bonusAd * r.bonusAdPercent;
  }
  const total0 = addStats(addStats(addStats(base, fromItems), fromRunes), fromStacks);
  const fromRole = roleArg
    ? roleStats(role, roleArg.midBonusPercent, {
        bonusAd: fromItems.attackDamage + fromRunes.attackDamage + fromStacks.attackDamage,
        totalAp: total0.abilityPower,
        inJungle: roleArg.inJungle,
        outOfCombat: !!stacksArg?.inputs.outOfCombat,
      })
    : emptyStats();
  const total = addStats(total0, fromRole);

  const moveSpeedUncapped =
    (base.moveSpeed + fromItems.moveSpeed + fromRunes.moveSpeed + fromStacks.moveSpeed + fromRole.moveSpeed) *
    (1 + fromItems.moveSpeedPercent + fromRunes.moveSpeedPercent + fromStacks.moveSpeedPercent + fromRole.moveSpeedPercent);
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
    runes: fromRunes,
    stacks: fromStacks,
    stackEffects,
    role: fromRole,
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
