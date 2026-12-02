import type { Champion, Item, Role, RuneTree, StatBlock } from '../types';
import { ATTACK_SPEED_CAP, attackSpeed, attackSpeedRatioOf, championStatsAtLevel, clampLevel } from './champion';
import { autoAttackDps, damageMultiplier, damageReduction, effectiveHp } from './derived';
import {
  applyEffects, applyLate, computeShields, cooldownReduction, effectLines, emptyItemEffectInputs, isMelee, resolveEffects, shieldTotal,
  type EffectContext, type ExtraStats, type ItemEffectInputs, type ItemEffectLine, type ShieldLine,
} from './itemEffects';
import { applyMoveSpeedSoftCap, moveSpeedBeforeCaps } from './moveSpeed';
import { permanentRuneStats, type RuneEffectNote } from './runeEffects';
import { maxLevelForRole, roleStats } from './roles';
import { sumItemStats, totalGold } from './items';
import { FALLBACK_SHARD_VALUES, adaptiveType, emptyRunePage, flatRuneStats, shardStats, type RunePage, type ShardValues } from './runes';
import { stackStats, type StackEffectLine, type StackInputs } from './stacks';
import { STAT_KEYS, addStats, emptyStats } from './stats';

export interface DerivedMetrics {
  ehpPhysical: number;
  ehpMagic: number;
  damageReductionPhysical: number;
  damageReductionMagic: number;
  autoAttackDps: number;
  /** Fractions of the cooldown that are removed (0.2 = 20 % shorter). */
  basicCooldownReduction: number;
  ultimateCooldownReduction: number;
  summonerCooldownReduction: number;
}

export interface BuildResult {
  level: number;
  /** Champion at level, no items. */
  base: StatBlock;
  /** Sum of the items' stats plus the permanent item passives (see itemEffects.ts). */
  items: StatBlock;
  /** Stat shards and flat stat runes (Revitalize) of the rune page (all zero without a page). */
  runes: StatBlock;
  /** Stacking runes, kill-based items and champion passives (all zero without stacks). */
  stacks: StatBlock;
  /** Active stack effects, for display. */
  stackEffects: StackEffectLine[];
  /** Notes of the unconditional runes (Transcendence, Celerity, Jack of All Trades), for display. */
  runeNotes: RuneEffectNote[];
  /** Jack of All Trades stack count, null without the rune. */
  jackStacks: number | null;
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
  /** Attack speed ratio used (Community Dragon, else base attack speed). */
  attackSpeedRatio: number;
  /** Final attacks per second (capped). */
  attackSpeed: number;
  attackSpeedUncapped: number;
  derived: DerivedMetrics;
  totalGold: number;
  /** Item passive / active lines (permanent and situational) for display. */
  itemEffects: ItemEffectLine[];
  /** Permanent extras (Spirit Visage incoming modifier, ...). */
  extras: ExtraStats;
  /** Enabled situational effects only: situationalTotal - total. */
  situational: StatBlock;
  /** Total with the enabled situational effects. */
  situationalTotal: StatBlock;
  /** Permanent + enabled situational extras. */
  situationalExtras: ExtraStats;
  /** Attacks per second (capped) with situational effects. */
  situationalAttackSpeed: number;
  /** situationalAttackSpeed - attackSpeed. */
  situationalAttackSpeedDelta: number;
  /** Shields of enabled situational effects (raw and final). */
  shields: ShieldLine[];
  /** Derived metrics with the situational stats; EHP also with all enabled shields up. */
  situationalDerived: DerivedMetrics & { ehpPhysicalWithShields: number; ehpMagicWithShields: number };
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
  /** Role quest completed (default true). Without it there is no level 20 for Top, no Mid bonus and no Jungle move speed. */
  questCompleted?: boolean;
}

export function calculateBuild(
  champion: Champion,
  level: number,
  items: ReadonlyArray<Item>,
  runePage?: RunePage,
  stacksArg?: StacksArg,
  roleArg?: RoleArg,
  itemEffectInputs?: ItemEffectInputs,
  shardValues: ShardValues = FALLBACK_SHARD_VALUES,
): BuildResult {
  const role: Role = roleArg?.role ?? 'none';
  const lvl = clampLevel(level, maxLevelForRole(role, roleArg?.questCompleted ?? true));
  const base = championStatsAtLevel(champion, lvl);
  const itemStats = sumItemStats(items);
  const adaptive = adaptiveType(champion, itemStats);
  const fromRunes = runePage ? shardStats(runePage.shardIds, lvl, adaptive, shardValues) : emptyStats();
  let runeNotes: RuneEffectNote[] = [];
  let jackStacks: number | null = null;
  let moveSpeedEffectiveness = 0;
  if (runePage && stacksArg) {
    Object.assign(fromRunes, addStats(fromRunes, flatRuneStats(runePage, stacksArg.runeTrees)));
    const perm = permanentRuneStats(runePage, stacksArg.runeTrees, lvl, itemStats, adaptive);
    Object.assign(fromRunes, addStats(fromRunes, perm.stats));
    runeNotes = perm.notes;
    jackStacks = perm.jackStacks;
    moveSpeedEffectiveness = perm.moveSpeedBonusEffectiveness;
  }
  const fromStacks = emptyStats();
  let stackEffects: StackEffectLine[] = [];
  if (stacksArg) {
    const r = stackStats(champion, lvl, items, runePage ?? emptyRunePage(), stacksArg.runeTrees, stacksArg.inputs, adaptive);
    Object.assign(fromStacks, r.stats);
    stackEffects = r.effects;
    // Rengar: % of all other bonus AD (items + runes + stacks).
    const bonusAd = itemStats.attackDamage + fromRunes.attackDamage + fromStacks.attackDamage;
    fromStacks.attackDamage += bonusAd * r.bonusAdPercent;
    // Conditioning / Overgrowth: % of the total armor, magic resist and max health (items + runes + stacks, role and item passives excluded).
    fromStacks.armor += (base.armor + itemStats.armor + fromRunes.armor + fromStacks.armor) * r.armorPercent;
    fromStacks.magicResist += (base.magicResist + itemStats.magicResist + fromRunes.magicResist + fromStacks.magicResist) * r.magicResistPercent;
    fromStacks.hp += (base.hp + itemStats.hp + fromRunes.hp + fromStacks.hp) * r.healthPercent;
  }

  const effectCtx: EffectContext = {
    level: lvl, melee: isMelee(champion), adaptive, base, itemHp: itemStats.hp,
    inputs: itemEffectInputs ?? emptyItemEffectInputs(),
  };
  const resolved = resolveEffects(items, effectCtx);
  const pre = addStats(addStats(addStats(base, itemStats), fromRunes), fromStacks);
  const baseAS = champion.stats.base.attackSpeed;
  const asRatio = attackSpeedRatioOf(champion);

  /** The whole pipeline once, with or without the enabled situational effects. */
  const pipeline = (situational: boolean) => {
    const passes = applyEffects(resolved, pre, situational);
    let fromItems = addStats(itemStats, passes.add);
    const total0 = addStats(addStats(addStats(base, fromItems), fromRunes), fromStacks);
    const fromRole = roleArg
      ? roleStats(role, roleArg.midBonusPercent, {
          bonusAd: fromItems.attackDamage + fromRunes.attackDamage + fromStacks.attackDamage,
          totalAp: total0.abilityPower,
          inJungle: roleArg.inJungle,
          outOfCombat: !!stacksArg?.inputs.outOfCombat,
        }, roleArg.questCompleted ?? true)
      : emptyStats();
    const moveSpeedUncapped = moveSpeedBeforeCaps(
      base.moveSpeed,
      fromItems.moveSpeed + fromRunes.moveSpeed + fromStacks.moveSpeed + fromRole.moveSpeed,
      fromItems.moveSpeedPercent + fromRunes.moveSpeedPercent + fromStacks.moveSpeedPercent + fromRole.moveSpeedPercent,
      moveSpeedEffectiveness,
    );
    const moveSpeed = applyMoveSpeedSoftCap(moveSpeedUncapped);
    // Swiftmarch (from the final move speed), then Rabadon's (total AP, last).
    const late = applyLate(resolved, { moveSpeed, totalAp: total0.abilityPower + fromRole.abilityPower });
    fromItems = addStats(fromItems, late.add);
    const total = addStats(addStats(addStats(addStats(base, fromItems), fromRunes), fromStacks), fromRole);
    total.moveSpeed = moveSpeed;
    total.hpRegen = base.hpRegen * (1 + fromItems.baseHpRegenPercent) + fromItems.hpRegen;
    total.manaRegen = base.manaRegen * (1 + fromItems.baseManaRegenPercent) + fromItems.manaRegen;
    const asUncapped = baseAS + asRatio * total.bonusAttackSpeed;
    const as = attackSpeed(baseAS, total.bonusAttackSpeed, ATTACK_SPEED_CAP, asRatio);
    const summaries = new Map([...passes.summaries, ...late.summaries]);
    return { fromItems, fromRole, total, moveSpeedUncapped, as, asUncapped, extras: passes.extras, summaries };
  };

  const derivedOf = (total: StatBlock, as: number, extras: ExtraStats): DerivedMetrics => ({
    ehpPhysical: effectiveHp(total.hp, total.armor),
    ehpMagic: effectiveHp(total.hp, total.magicResist),
    damageReductionPhysical: damageReduction(total.armor),
    damageReductionMagic: damageReduction(total.magicResist),
    autoAttackDps: autoAttackDps(total.attackDamage, as, total.critChance, total.critDamage),
    basicCooldownReduction: cooldownReduction(total.abilityHaste + total.basicAbilityHaste, extras.basicCooldownProgression),
    ultimateCooldownReduction: cooldownReduction(total.abilityHaste + total.ultimateAbilityHaste),
    summonerCooldownReduction: cooldownReduction(total.summonerSpellHaste),
  });

  const normal = pipeline(false);
  const sit = pipeline(true);
  const situational = emptyStats();
  for (const k of STAT_KEYS) situational[k] = sit.total[k] - normal.total[k];

  const shields = computeShields(resolved, sit.total, base, sit.extras);

  return {
    level: lvl,
    base,
    items: normal.fromItems,
    runes: fromRunes,
    stacks: fromStacks,
    stackEffects,
    runeNotes,
    jackStacks,
    role: normal.fromRole,
    total: normal.total,
    moveSpeedUncapped: normal.moveSpeedUncapped,
    baseAttackSpeed: baseAS,
    attackSpeedRatio: asRatio,
    attackSpeed: normal.as,
    attackSpeedUncapped: normal.asUncapped,
    derived: derivedOf(normal.total, normal.as, normal.extras),
    totalGold: totalGold(items),
    itemEffects: effectLines(resolved, normal.summaries),
    extras: normal.extras,
    situational,
    situationalTotal: sit.total,
    situationalExtras: sit.extras,
    situationalAttackSpeed: sit.as,
    situationalAttackSpeedDelta: sit.as - normal.as,
    shields,
    situationalDerived: {
      ...derivedOf(sit.total, sit.as, sit.extras),
      ehpPhysicalWithShields: (sit.total.hp + shieldTotal(shields, 'physical')) / damageMultiplier(sit.total.armor),
      ehpMagicWithShields: (sit.total.hp + shieldTotal(shields, 'magic')) / damageMultiplier(sit.total.magicResist),
    },
  };
}
