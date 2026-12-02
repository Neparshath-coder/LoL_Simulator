/**
 * Matchups between two builds: damage and effective HP in both directions, from the "combat stats" of each side
 * (final stats with the enabled situational item effects and the checked ability self-buffs). Pure. See features/enemies.md.
 */
import type { Ability, AbilitySlot, StatBlock } from '../types';
import { abilityDamage, abilityDps, effectiveResist, type AbilityContext } from './abilities';
import type { RankedSlot } from './abilityView';
import type { BuildResult } from './build';
import { ATTACK_SPEED_CAP, attackSpeed } from './champion';
import { damageMultiplier, effectiveHp } from './derived';
import { shieldTotal, type ShieldLine } from './itemEffects';
import { applyMoveSpeedSoftCap, removeMoveSpeedSoftCap } from './moveSpeed';
import { addStats } from './stats';

export interface CombatStats {
  total: StatBlock;
  /** Attacks per second (capped) for `total.bonusAttackSpeed`. */
  attackSpeed: number;
}

/**
 * Situational total plus the ability buff contribution. The contribution is computed from `result.total` (no feedback loop)
 * and only added on top; attack speed is recomputed with its cap.
 */
export function combatStats(result: BuildResult, buffContribution: StatBlock): CombatStats {
  const sit = result.situationalTotal;
  const total = addStats(sit, buffContribution);
  // Move speed: situational total is soft-capped, so undo the cap, add the buff flat / percent, cap again.
  const rawFlat = removeMoveSpeedSoftCap(sit.moveSpeed) / (1 + sit.moveSpeedPercent);
  total.moveSpeed = applyMoveSpeedSoftCap((rawFlat + buffContribution.moveSpeed) * (1 + sit.moveSpeedPercent + buffContribution.moveSpeedPercent));
  return { total, attackSpeed: attackSpeed(result.baseAttackSpeed, total.bonusAttackSpeed, ATTACK_SPEED_CAP, result.attackSpeedRatio) };
}

/** Physical resist (armor) of the defender after the attacker's percent armor penetration and lethality. */
export function physicalResistAgainst(defender: StatBlock, attacker: StatBlock): number {
  return effectiveResist(defender.armor, attacker.armorPenPercent, attacker.lethality);
}

/** Magic resist of the defender after the attacker's percent and flat magic penetration. */
export function magicResistAgainst(defender: StatBlock, attacker: StatBlock): number {
  return effectiveResist(defender.magicResist, attacker.magicPenPercent, attacker.magicPenFlat);
}

export interface EhpAgainst {
  /** Armor / magic resist after the attacker's penetration. */
  effectiveArmor: number;
  effectiveMagicResist: number;
  /** Damage taken multipliers after penetration (1 = no reduction). */
  physicalMultiplier: number;
  magicMultiplier: number;
  physical: number;
  magic: number;
  /** True damage ignores resists: the plain health. */
  true: number;
  /** Plus the shields that absorb all damage types. */
  trueWithShields: number;
  /** With every given shield up (`all` shields count for both types; there is no true damage shield here). */
  physicalWithShields: number;
  magicWithShields: number;
}

export function ehpAgainst(defender: StatBlock, attacker: StatBlock, shields: ReadonlyArray<ShieldLine> = []): EhpAgainst {
  const armor = physicalResistAgainst(defender, attacker);
  const mr = magicResistAgainst(defender, attacker);
  return {
    effectiveArmor: armor,
    effectiveMagicResist: mr,
    physicalMultiplier: damageMultiplier(armor),
    magicMultiplier: damageMultiplier(mr),
    physical: effectiveHp(defender.hp, armor),
    magic: effectiveHp(defender.hp, mr),
    true: defender.hp,
    trueWithShields: defender.hp + shields.filter((x) => x.type === 'all').reduce((a, x) => a + x.final, 0),
    physicalWithShields: effectiveHp(defender.hp + shieldTotal(shields, 'physical'), armor),
    magicWithShields: effectiveHp(defender.hp + shieldTotal(shields, 'magic'), mr),
  };
}

export interface AutoAttackDamage {
  /** Average damage per hit before armor, crit averaged (crit chance capped at 100 %). */
  perHit: number;
  perHitAfterArmor: number;
  dps: number;
  dpsAfterArmor: number;
  /** perHitAfterArmor as a fraction of the defender's HP. */
  fractionOfHp: number;
}

export function autoAttackAgainst(attacker: CombatStats, defender: StatBlock): AutoAttackDamage {
  const a = attacker.total;
  const chance = Math.min(1, Math.max(0, a.critChance));
  const perHit = a.attackDamage * (1 + chance * (a.critDamage - 1));
  const mult = damageMultiplier(physicalResistAgainst(defender, a));
  return { perHit, perHitAfterArmor: perHit * mult, dps: perHit * attacker.attackSpeed, dpsAfterArmor: perHit * mult * attacker.attackSpeed, fractionOfHp: defender.hp > 0 ? (perHit * mult) / defender.hp : 0 };
}

export interface AbilityDamageRow {
  id: string;
  slot: AbilitySlot;
  group?: string;
  name: string;
  /** Rank used (passives: 1). */
  rank: number;
  perCast: number;
  perCastAfterResist: number;
  /** Damage per second of cooldown; null without a cooldown. */
  dps: number | null;
  dpsAfterResist: number | null;
  /** `perCastAfterResist` as a fraction of the defender's HP. */
  fractionOfHp: number;
  /** Some damage has an unknown / mixed type and is not reduced by resists. */
  typeUnknown: boolean;
}

/** The ability evaluation context of an attacker fighting a defender at full health. */
export function attackerContext(attacker: MatchupSide, defender: StatBlock): AbilityContext {
  return {
    base: attacker.base,
    total: attacker.combat.total,
    level: attacker.level,
    attackSpeed: attacker.combat.attackSpeed,
    stacks: attacker.stacks,
    target: { armor: defender.armor, magicResist: defender.magicResist, maxHp: defender.hp, currentHpPercent: 1 },
  };
}

/** Damage of every ability that deals damage (learned abilities and passives at rank 1). */
export function abilityDamageRows(attacker: MatchupSide, defender: StatBlock): AbilityDamageRow[] {
  const ctx = attackerContext(attacker, defender);
  const rows: AbilityDamageRow[] = [];
  for (const a of attacker.abilities ?? []) {
    const rank = a.slot === 'P' ? 1 : attacker.ranks[a.slot as RankedSlot] ?? 0;
    if (rank < 1) continue;
    const d = abilityDamage(a, rank, ctx);
    if (d.lines.length === 0) continue;
    const dps = abilityDps(a, rank, ctx);
    rows.push({
      id: a.id,
      slot: a.slot,
      group: a.group,
      name: a.name,
      rank,
      perCast: d.total,
      perCastAfterResist: d.totalAfterResist,
      dps: dps ? dps.dps : null,
      dpsAfterResist: dps ? dps.dpsAfterResist : null,
      fractionOfHp: defender.hp > 0 ? d.totalAfterResist / defender.hp : 0,
      typeUnknown: d.hasUnknownType,
    });
  }
  return rows;
}

/** Everything the matchup needs of one side. */
export interface MatchupSide {
  combat: CombatStats;
  /** Champion at the level without items (`BuildResult.base`). */
  base: StatBlock;
  level: number;
  shields: ReadonlyArray<ShieldLine>;
  /** Null while the abilities are not loaded. */
  abilities: ReadonlyArray<Ability> | null;
  ranks: Readonly<Partial<Record<RankedSlot, number>>>;
  stacks: number;
}

export function makeSide(
  result: BuildResult,
  combat: CombatStats,
  abilities: ReadonlyArray<Ability> | null,
  ranks: Readonly<Partial<Record<RankedSlot, number>>>,
  stacks: number,
): MatchupSide {
  return { combat, base: result.base, level: result.level, shields: result.shields, abilities, ranks, stacks };
}

export interface MatchupDirection {
  autoAttack: AutoAttackDamage;
  abilities: AbilityDamageRow[];
  /** The defender's effective HP against this attacker. */
  defenderEhp: EhpAgainst;
}

export function direction(attacker: MatchupSide, defender: MatchupSide): MatchupDirection {
  return {
    autoAttack: autoAttackAgainst(attacker.combat, defender.combat.total),
    abilities: abilityDamageRows(attacker, defender.combat.total),
    defenderEhp: ehpAgainst(defender.combat.total, attacker.combat.total, defender.shields),
  };
}

export interface Matchup {
  /** `a` attacks `b`: damage dealt by a, EHP of b against a. */
  aToB: MatchupDirection;
  bToA: MatchupDirection;
}

export function matchup(a: MatchupSide, b: MatchupSide): Matchup {
  return { aToB: direction(a, b), bToA: direction(b, a) };
}
