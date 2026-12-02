/**
 * Matchups between two builds: damage and effective HP in both directions, from the "combat stats" of each side
 * (final stats with the enabled situational item effects and the checked ability self-buffs). Pure. See features/enemies.md.
 */
import type { Ability, AbilitySlot, Item, StatBlock } from '../types';
import { abilityDamage, abilityDps, effectiveResist, type AbilityContext } from './abilities';
import type { RankedSlot } from './abilityView';
import type { BuildResult } from './build';
import { ATTACK_SPEED_CAP, attackSpeed } from './champion';
import { damageMultiplier, effectiveHp } from './derived';
import { shieldTotal, type ExtraStats, type ShieldLine } from './itemEffects';
import { applyMoveSpeedSoftCap, removeMoveSpeedSoftCap } from './moveSpeed';
import { onHitAfterResist, onHitLines, procAfterResist, spellbladeProc, type OnHitAttacker, type OnHitResult, type SpellbladeProc } from './onHit';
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

/** Item extras that matter in a matchup (all optional, missing = 0). */
export type MatchupExtras = Partial<ExtraStats>;

/** Armor reduced by a percentage debuff (Black Cleaver Carve) before penetration; only positive armor is reduced. */
export function armorAfterReduction(armor: number, reduction = 0): number {
  return armor > 0 && reduction > 0 ? armor * (1 - Math.min(1, reduction)) : armor;
}

/** The defender as the attacker sees it: armor after the attacker's Carve (before penetration). */
function carved(defender: StatBlock, attackerExtras?: MatchupExtras): StatBlock {
  const r = attackerExtras?.targetArmorReduction ?? 0;
  return r > 0 ? { ...defender, armor: armorAfterReduction(defender.armor, r) } : defender;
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

export function ehpAgainst(defender: StatBlock, attacker: StatBlock, shields: ReadonlyArray<ShieldLine> = [], attackerExtras?: MatchupExtras): EhpAgainst {
  const armor = physicalResistAgainst(carved(defender, attackerExtras), attacker);
  const mr = magicResistAgainst(defender, attacker);
  // Abyssal Mask Unmake: magic damage taken x(1 + x), so magic EHP / (1 + x).
  const magicTaken = 1 + (attackerExtras?.targetMagicDamageTaken ?? 0);
  return {
    effectiveArmor: armor,
    effectiveMagicResist: mr,
    physicalMultiplier: damageMultiplier(armor),
    magicMultiplier: damageMultiplier(mr) * magicTaken,
    physical: effectiveHp(defender.hp, armor),
    magic: effectiveHp(defender.hp, mr) / magicTaken,
    true: defender.hp,
    trueWithShields: defender.hp + shields.filter((x) => x.type === 'all').reduce((a, x) => a + x.final, 0),
    physicalWithShields: effectiveHp(defender.hp + shieldTotal(shields, 'physical'), armor),
    magicWithShields: effectiveHp(defender.hp + shieldTotal(shields, 'magic'), mr) / magicTaken,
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
  /** Average item on-hit damage per attack before resists (0 without on-hit lines); not crit-multiplied. */
  onHitPerHit: number;
  /** The same after resists: physical x the attack's armor multiplier, magic x magic resist multiplier x (1 + Unmake). Plating, Rock Solid, Resilience do not apply. */
  onHitAfterResist: number;
  /** perHitAfterArmor + onHitAfterResist. */
  perHitWithOnHit: number;
  /** perHitWithOnHit x attacks per second (Frozen Heart slowed). */
  dpsWithOnHit: number;
  /** perHitWithOnHit as a fraction of the defender's HP. */
  fractionOfHpWithOnHit: number;
}

/**
 * One auto attack against a defender. `attackerExtras` (Carve) and `defenderExtras` (Plating, Resilience, Rock Solid, Winter's Caress)
 * are optional; without them the result is the plain armor formula. The reductions apply after armor, normal and crit hit separately
 * (see features/item-effects.md, "Damage reduction"); `perHit` and `dps` stay before armor and reductions.
 */
export function autoAttackAgainst(attacker: CombatStats, defender: StatBlock, attackerExtras?: MatchupExtras, defenderExtras?: MatchupExtras, onHit?: Pick<OnHitResult, 'physical' | 'magic'>): AutoAttackDamage {
  const a = attacker.total;
  const chance = Math.min(1, Math.max(0, a.critChance));
  const perHit = a.attackDamage * (1 + chance * (a.critDamage - 1));
  const mult = damageMultiplier(physicalResistAgainst(carved(defender, attackerExtras), a));
  const plating = defenderExtras?.attackDamageReduction ?? 0;
  const critRed = defenderExtras?.critDamageReduction ?? 0;
  const flat = defenderExtras?.attackFlatReduction ?? 0;
  const flatCap = defenderExtras?.attackFlatReductionCap ?? 0;
  let perHitAfterArmor = perHit * mult;
  if (plating > 0 || critRed > 0 || flat > 0) {
    const reduce = (raw: number): number => {
      const afterArmor = raw * mult;
      const afterRock = afterArmor - Math.min(flat, flatCap * afterArmor);
      return afterRock * (1 - plating);
    };
    perHitAfterArmor = (1 - chance) * reduce(a.attackDamage) + chance * reduce(a.attackDamage * a.critDamage * (1 - critRed));
  }
  const slow = defenderExtras?.targetAttackSpeedSlow ?? 0;
  const aps = slow > 0 ? Math.min(ATTACK_SPEED_CAP, attacker.attackSpeed * (1 - slow)) : attacker.attackSpeed;
  const magicMult = damageMultiplier(magicResistAgainst(defender, a)) * (1 + (attackerExtras?.targetMagicDamageTaken ?? 0));
  const onHitPerHit = onHit ? onHit.physical + onHit.magic : 0;
  const onHitAfter = onHit ? onHitAfterResist(onHit, mult, magicMult) : 0;
  const perHitWithOnHit = perHitAfterArmor + onHitAfter;
  return {
    perHit, perHitAfterArmor, dps: perHit * attacker.attackSpeed, dpsAfterArmor: perHitAfterArmor * aps, fractionOfHp: defender.hp > 0 ? perHitAfterArmor / defender.hp : 0,
    onHitPerHit, onHitAfterResist: onHitAfter, perHitWithOnHit, dpsWithOnHit: perHitWithOnHit * aps, fractionOfHpWithOnHit: defender.hp > 0 ? perHitWithOnHit / defender.hp : 0,
  };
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
  const seen = carved(defender, attacker.extras);
  return {
    base: attacker.base,
    total: attacker.combat.total,
    level: attacker.level,
    attackSpeed: attacker.combat.attackSpeed,
    stacks: attacker.stacks,
    target: { armor: seen.armor, magicResist: seen.magicResist, maxHp: seen.hp, currentHpPercent: 1 },
    targetMagicDamageTaken: attacker.extras?.targetMagicDamageTaken,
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

/** What `onHitLines` needs besides the stats: the build's items, melee flag and whether Guinsoo's Phantom Hit is active. */
export interface OnHitSideInputs {
  items: ReadonlyArray<Item>;
  melee: boolean;
  phantomHit: boolean;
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
  /** Items and flags for the on-hit damage and Spellblade (missing = none). */
  onHit?: OnHitSideInputs;
  /** Situational item extras (`BuildResult.situationalExtras`): attacker debuffs and defender reductions. Missing = none. */
  extras?: MatchupExtras;
}

export function makeSide(
  result: BuildResult,
  combat: CombatStats,
  abilities: ReadonlyArray<Ability> | null,
  ranks: Readonly<Partial<Record<RankedSlot, number>>>,
  stacks: number,
  onHit?: OnHitSideInputs,
): MatchupSide {
  return { combat, base: result.base, level: result.level, shields: result.shields, abilities, ranks, stacks, extras: result.situationalExtras, onHit };
}

export interface SpellbladeDamage {
  itemName: string;
  damageType: 'physical' | 'magic';
  perProc: number;
  perProcAfterResist: number;
  cooldown: number;
  fractionOfHp: number;
}

export interface MatchupDirection {
  autoAttack: AutoAttackDamage;
  /** Item on-hit lines against this defender (BotRK / Kraken use its max health at 100 %). */
  onHitLines: OnHitResult['lines'];
  /** Null without a Spellblade item. */
  spellblade: SpellbladeDamage | null;
  abilities: AbilityDamageRow[];
  /** The defender's effective HP against this attacker. */
  defenderEhp: EhpAgainst;
}

/** Attacker stats for the on-hit formulas, from its combat stats. */
function onHitAttacker(side: MatchupSide): OnHitAttacker {
  const t = side.combat.total;
  return { baseAd: side.base.attackDamage, bonusAd: Math.max(0, t.attackDamage - side.base.attackDamage), ap: t.abilityPower, maxHp: t.hp, maxMana: t.mana, critChance: t.critChance };
}

function spellbladeAgainst(attacker: MatchupSide, defender: StatBlock, proc: SpellbladeProc | null): SpellbladeDamage | null {
  if (!proc) return null;
  const a = attacker.combat.total;
  const physical = damageMultiplier(physicalResistAgainst(carved(defender, attacker.extras), a));
  const magic = damageMultiplier(magicResistAgainst(defender, a)) * (1 + (attacker.extras?.targetMagicDamageTaken ?? 0));
  const after = procAfterResist(proc, physical, magic);
  return { itemName: proc.itemName, damageType: proc.damageType, perProc: proc.perProc, perProcAfterResist: after, cooldown: proc.cooldown, fractionOfHp: defender.hp > 0 ? after / defender.hp : 0 };
}

export function direction(attacker: MatchupSide, defender: MatchupSide): MatchupDirection {
  const oh = attacker.onHit;
  const stats = onHitAttacker(attacker);
  const lines = oh ? onHitLines(oh.items, stats, oh.melee, attacker.level, oh.phantomHit, { maxHp: defender.combat.total.hp, currentHpPercent: 1 }) : null;
  return {
    autoAttack: autoAttackAgainst(attacker.combat, defender.combat.total, attacker.extras, defender.extras, lines ?? undefined),
    onHitLines: lines?.lines ?? [],
    spellblade: oh ? spellbladeAgainst(attacker, defender.combat.total, spellbladeProc(oh.items, stats)) : null,
    abilities: abilityDamageRows(attacker, defender.combat.total),
    defenderEhp: ehpAgainst(defender.combat.total, attacker.combat.total, defender.shields, attacker.extras),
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
