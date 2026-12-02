import type { Champion, Item, Role, RuneTree, StatBlock } from '../types';
import { effectiveResist, type TargetInputs } from './abilities';
import { ATTACK_SPEED_CAP, attackSpeed, attackSpeedRatioOf, championStatsAtLevel, clampLevel } from './champion';
import { autoAttackDps, damageMultiplier, damageReduction, effectiveHp } from './derived';
import {
  applyEffects, applyLate, computeHeals, computeShields, cooldownReduction, effectLines, emptyItemEffectInputs, healTotal, hpRegenMultiplier, isMelee, resolveEffects, rodOfAgesLevelUp, shieldTotal,
  type EffectContext, type ExtraStats, type HealLine, type ItemEffectInputs, type ItemEffectLine, type ShieldLine,
} from './itemEffects';
import { applyMoveSpeedSoftCap, moveSpeedBeforeCaps } from './moveSpeed';
import { onHitAfterResist, onHitLines, phantomHitActive, procAfterResist, spellbladeProc, type OnHitLine, type SpellbladeProc } from './onHit';
import { permanentRuneStats, type RuneEffectNote } from './runeEffects';
import { maxLevelForRole, roleStats } from './roles';
import { sumItemStats, totalGold } from './items';
import { FALLBACK_SHARD_VALUES, adaptiveType, emptyRunePage, flatRuneStats, revitalizeLowHealthAmp, shardStats, type RunePage, type ShardValues } from './runes';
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

/** On-hit damage and Spellblade of a build (see onHit.ts). `vsTarget` is null when no target was given. */
export interface OnHitMetrics {
  lines: OnHitLine[];
  /** Average on-hit damage per attack by type and in total (before resists, Kraken proc / 3, Phantom Hit x4/3). */
  physical: number;
  magic: number;
  onHitPerHit: number;
  /** Attack damage per hit with the average crit (before resists), the existing auto-attack metric without the attack speed. */
  attackPerHit: number;
  /** (attackPerHit + onHitPerHit) x attacks per second, before resists. */
  autoAttackDpsWithOnHit: number;
  spellblade: SpellbladeProc | null;
  vsTarget: null | {
    /** Damage taken multipliers of the target after the build's penetration. */
    physicalMultiplier: number;
    magicMultiplier: number;
    attackPerHit: number;
    onHitPerHit: number;
    perHit: number;
    /** Auto attack DPS with on-hit after resists. */
    dps: number;
    /** Spellblade proc after resists (null without a Spellblade item). */
    spellbladePerProc: number | null;
  };
}

export interface BuildResult {
  /** Effective level (the chosen level plus the Rod of Ages level-up). */
  level: number;
  /** Levels gained from Rod of Ages (0 or 1). */
  levelBonus: number;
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
  /** Self heals of enabled situational effects (raw and final). */
  heals: HealLine[];
  /** Derived metrics with the situational stats; EHP also with all enabled shields (and heals) up. */
  /** On-hit damage and Spellblade with the normal (non-situational) stats; `vsTarget` filled when `onHitTarget` was given. */
  onHit: OnHitMetrics;
  situationalDerived: DerivedMetrics & {
    ehpPhysicalWithShields: number; ehpMagicWithShields: number;
    ehpPhysicalWithShieldsAndHeals: number; ehpMagicWithShieldsAndHeals: number;
  };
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
  onHitTarget?: TargetInputs,
): BuildResult {
  const role: Role = roleArg?.role ?? 'none';
  const maxLevel = maxLevelForRole(role, roleArg?.questCompleted ?? true);
  const chosenLevel = clampLevel(level, maxLevel);
  // Rod of Ages at max stacks: +1 level (keeps the role's level cap). Everything below uses the effective level.
  const levelBonus = rodOfAgesLevelUp(items, itemEffectInputs ?? emptyItemEffectInputs()) && chosenLevel < maxLevel ? 1 : 0;
  const lvl = chosenLevel + levelBonus;
  const base = championStatsAtLevel(champion, lvl);
  const itemStats = sumItemStats(items);
  const adaptive = adaptiveType(champion, itemStats);
  const fromRunes = runePage ? shardStats(runePage.shardIds, lvl, adaptive, shardValues) : emptyStats();
  let runeNotes: RuneEffectNote[] = [];
  let jackStacks: number | null = null;
  let moveSpeedEffectiveness = 0;
  let lowHealthAmp = 0;
  if (runePage && stacksArg) {
    Object.assign(fromRunes, addStats(fromRunes, flatRuneStats(runePage, stacksArg.runeTrees)));
    const perm = permanentRuneStats(runePage, stacksArg.runeTrees, lvl, itemStats, adaptive);
    Object.assign(fromRunes, addStats(fromRunes, perm.stats));
    lowHealthAmp = revitalizeLowHealthAmp(runePage, stacksArg.runeTrees);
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
    // Spirit Visage multiplies the total health regen (after the role step).
    total.hpRegen = (base.hpRegen * (1 + fromItems.baseHpRegenPercent) + fromItems.hpRegen) * hpRegenMultiplier(resolved);
    total.manaRegen = base.manaRegen * (1 + fromItems.baseManaRegenPercent) + fromItems.manaRegen;
    const asUncapped = baseAS + asRatio * total.bonusAttackSpeed;
    const as = attackSpeed(baseAS, total.bonusAttackSpeed, ATTACK_SPEED_CAP, asRatio);
    const summaries = new Map([...passes.summaries, ...late.summaries]);
    const extras = { ...passes.extras, lowHealthHealShieldAmp: lowHealthAmp };
    return { fromItems, fromRole, total, moveSpeedUncapped, as, asUncapped, extras, summaries };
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
  const heals = computeHeals(resolved, sit.total, base, sit.extras);

  return {
    level: lvl,
    levelBonus,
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
    heals,
    onHit: onHitMetrics(items, normal.total, base, lvl, normal.as, isMelee(champion), itemEffectInputs ?? emptyItemEffectInputs(), onHitTarget),
    situationalDerived: {
      ...derivedOf(sit.total, sit.as, sit.extras),
      ehpPhysicalWithShields: (sit.total.hp + shieldTotal(shields, 'physical')) / damageMultiplier(sit.total.armor),
      ehpMagicWithShields: (sit.total.hp + shieldTotal(shields, 'magic')) / damageMultiplier(sit.total.magicResist),
      ehpPhysicalWithShieldsAndHeals: (sit.total.hp + shieldTotal(shields, 'physical') + healTotal(heals)) / damageMultiplier(sit.total.armor),
      ehpMagicWithShieldsAndHeals: (sit.total.hp + shieldTotal(shields, 'magic') + healTotal(heals)) / damageMultiplier(sit.total.magicResist),
    },
  };
}

/**
 * On-hit damage and Spellblade of a build from its final stats. Physical on-hit uses the same armor multiplier as the attack
 * (after the build's armor penetration and lethality), magic on-hit the magic resist multiplier after magic penetration.
 * On-hit is not crit-multiplied. Pure; the UI calls it again with the effective target (selected enemy or custom).
 */
export function onHitMetrics(
  items: ReadonlyArray<Item>, total: StatBlock, base: StatBlock, level: number, attackSpeedValue: number, melee: boolean,
  inputs: ItemEffectInputs, target?: TargetInputs,
): OnHitMetrics {
  const attacker = {
    baseAd: base.attackDamage, bonusAd: Math.max(0, total.attackDamage - base.attackDamage), ap: total.abilityPower,
    maxHp: total.hp, maxMana: total.mana, critChance: total.critChance,
  };
  const r = onHitLines(items, attacker, melee, level, phantomHitActive(items, inputs), target ? { maxHp: target.maxHp, currentHpPercent: target.currentHpPercent } : undefined);
  const spell = spellbladeProc(items, attacker);
  const chance = Math.min(1, Math.max(0, total.critChance));
  const attackPerHit = total.attackDamage * (1 + chance * (total.critDamage - 1));
  let vsTarget: OnHitMetrics['vsTarget'] = null;
  if (target) {
    const physicalMultiplier = damageMultiplier(effectiveResist(target.armor, total.armorPenPercent, total.lethality));
    const magicMultiplier = damageMultiplier(effectiveResist(target.magicResist, total.magicPenPercent, total.magicPenFlat));
    const attackAfter = attackPerHit * physicalMultiplier;
    const onHitAfter = onHitAfterResist(r, physicalMultiplier, magicMultiplier);
    vsTarget = {
      physicalMultiplier, magicMultiplier, attackPerHit: attackAfter, onHitPerHit: onHitAfter, perHit: attackAfter + onHitAfter,
      dps: (attackAfter + onHitAfter) * attackSpeedValue,
      spellbladePerProc: spell ? procAfterResist(spell, physicalMultiplier, magicMultiplier) : null,
    };
  }
  return {
    lines: r.lines, physical: r.physical, magic: r.magic, onHitPerHit: r.total, attackPerHit,
    autoAttackDpsWithOnHit: (attackPerHit + r.total) * attackSpeedValue, spellblade: spell, vsTarget,
  };
}
