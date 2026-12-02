/**
 * Shared, framework-free types used by data/, engine/ and the UI.
 *
 * UNITS (important): every "percent" stat is stored as a FRACTION, exactly like
 * Data Dragon does for items (0.25 = 25 %). Flat stats are plain numbers.
 */
export interface StatBlock {
  hp: number;
  mana: number;
  /** HP regen per 5 seconds (flat). */
  hpRegen: number;
  /** Mana regen per 5 seconds (flat). */
  manaRegen: number;
  /** Bonus to BASE health regen, fraction (1.0 = +100 %). Items only. */
  baseHpRegenPercent: number;
  /** Bonus to BASE mana regen, fraction. Items only. */
  baseManaRegenPercent: number;
  armor: number;
  magicResist: number;
  attackDamage: number;
  abilityPower: number;
  /** BONUS attack speed as a fraction (0.25 = +25 %). Never the absolute attacks/second. */
  bonusAttackSpeed: number;
  /** Flat move speed. */
  moveSpeed: number;
  /** Percentage move speed, fraction (0.04 = 4 %). */
  moveSpeedPercent: number;
  attackRange: number;
  /** Fraction, 0.25 = 25 %. */
  critChance: number;
  /**
   * Crit damage multiplier. For a champion/total block the base is 1.75 (= 175 %);
   * for an item it is the BONUS fraction (0.3 = +30 %), so sums just work.
   */
  critDamage: number;
  /** Fraction. */
  lifeSteal: number;
  /** Fraction. */
  omnivamp: number;
  abilityHaste: number;
  /** Haste for basic (non-ultimate) abilities only, added on top of abilityHaste. */
  basicAbilityHaste: number;
  /** Haste for the ultimate only, added on top of abilityHaste. */
  ultimateAbilityHaste: number;
  /** Summoner spell haste. */
  summonerSpellHaste: number;
  lethality: number;
  /** Percent armor penetration, fraction. */
  armorPenPercent: number;
  magicPenFlat: number;
  /** Percent magic penetration, fraction. */
  magicPenPercent: number;
  /** Heal and shield power, fraction. */
  healShieldPower: number;
  /** Fraction. */
  tenacity: number;
  goldPer10: number;
}

export type StatKey = keyof StatBlock;

/** Champion stats at level 1 (Data Dragon `stats`, our names). */
export interface ChampionBaseStats {
  hp: number;
  mana: number;
  hpRegen: number;
  manaRegen: number;
  armor: number;
  magicResist: number;
  attackDamage: number;
  /** Absolute base attacks per second at level 1. */
  attackSpeed: number;
  /** Attack speed ratio (Community Dragon). Absent = base attack speed is used. */
  attackSpeedRatio?: number;
  moveSpeed: number;
  attackRange: number;
  critChance: number;
}

/** Per-level growth. `attackSpeed` is a FRACTION per level (Data Dragon 2.5 -> 0.025). */
export interface ChampionGrowth {
  hp: number;
  mana: number;
  hpRegen: number;
  manaRegen: number;
  armor: number;
  magicResist: number;
  attackDamage: number;
  attackSpeed: number;
}

export interface Champion {
  id: string;
  key: string;
  name: string;
  title: string;
  tags: string[];
  /** Image file name, e.g. "Aatrox.png". */
  image: string;
  stats: { base: ChampionBaseStats; perLevel: ChampionGrowth };
}

export type Role = 'none' | 'top' | 'jungle' | 'mid' | 'bot' | 'support';

/** Data parsed from the role quest items of Data Dragon. */
export interface RoleQuestData {
  /** Mid quest: bonus AD and AP as a fraction (0.08 = 8 %), null if the text could not be parsed. */
  midBonusPercent: number | null;
  /** Reward lines (plain text) per role. */
  rewards: Record<Exclude<Role, 'none'>, string[]>;
}

export interface Item {
  id: string;
  name: string;
  gold: { total: number; base: number; sell: number };
  stats: StatBlock;
  tags: string[];
  from: string[];
  into: string[];
  /** Image file name, e.g. "1036.png". */
  image: string;
  /** Raw Data Dragon HTML description. */
  description: string;
  /** Role whose quest reward unlocks this item (absent = everyone can buy it). */
  roleLock?: Role;
  /** True for tier 3 boots and World Atlas: also pickable with role None, picking one switches the role to roleLock. */
  roleTrigger?: true;
  /** Starter item (see `isStarter` in normalize.ts): at most one per build. */
  starter?: true;
  /** Id of the base tear item (Manamune, ...) this fully stacked item transforms from; not buyable in the shop in game. */
  transformsFrom?: string;
  /** Normalised search aliases from Data Dragon `colloq` ("bork", "botrk"); absent when none. */
  aliases?: string[];
}

export interface Rune {
  id: number;
  key: string;
  name: string;
  /** Icon path as in Data Dragon, e.g. "perk-images/Styles/...png" (no version in the URL). */
  icon: string;
  /** Short description, Data Dragon HTML (custom tags). */
  shortDesc: string;
  /** Long description, Data Dragon HTML (custom tags). */
  longDesc: string;
}

export interface RuneTree {
  id: number;
  key: string;
  name: string;
  icon: string;
  /** Slot 0 = keystones, slots 1-3 = the normal rune rows. */
  slots: Rune[][];
}

// ---------------------------------------------------------------------------
// Champion abilities (see features/abilities.md)
// ---------------------------------------------------------------------------

export type AbilitySlot = 'P' | 'Q' | 'W' | 'E' | 'R';

export type DamageType = 'physical' | 'magic' | 'true' | 'mixed';

/** Where a damage type came from: Community Dragon `DamageType`, the Data Dragon tooltip tag, or guessed from the scalings. */
export type DamageTypeSource = 'data' | 'tooltip' | 'inferred';

/**
 * A stat an ability formula can scale with. "bonus" = total - base, "base" = at the level, without items.
 * `attackSpeed` is attacks per second, `bonusAttackSpeed` is a fraction (0.5 = +50 %), `critChance` is a fraction,
 * `critDamage` is the multiplier (1.75 base), `bonusCritDamage` is the part above 1.75.
 */
export type AbilityStatRef =
  | 'abilityPower'
  | 'attackDamage' | 'bonusAttackDamage' | 'baseAttackDamage'
  | 'maxHp' | 'bonusHp' | 'baseHp'
  | 'armor' | 'bonusArmor' | 'baseArmor'
  | 'magicResist' | 'bonusMagicResist' | 'baseMagicResist'
  | 'attackSpeed' | 'bonusAttackSpeed'
  | 'moveSpeed' | 'bonusMoveSpeed' | 'baseMoveSpeed'
  | 'critChance' | 'critDamage' | 'bonusCritDamage'
  | 'mana'
  | 'lethality' | 'attackRange' | 'abilityHaste' | 'lifeSteal';

/** Which health of the TARGET a %-health part refers to. */
export type TargetHpBasis = 'max' | 'current' | 'missing';

/**
 * Expression tree of one ability number. Every node is evaluated for a rank (1-based) and a champion level (1-based).
 * Percent values stay fractions (0.8 = 80 %).
 */
export type ValueExpr =
  | { t: 'num'; v: number }
  /** Per-rank (`by: 'rank'`, index rank-1, clamped) or per-champion-level (`by: 'level'`, index level-1, clamped) values. */
  | { t: 'series'; by: 'rank' | 'level'; v: number[] }
  /** The value of a stat of the caster. */
  | { t: 'stat'; stat: AbilityStatRef }
  /** A health value of the target (needs the target inputs). */
  | { t: 'targetHp'; basis: TargetHpBasis }
  /** Buff / passive stack counter, defaults to 1 stack. */
  | { t: 'stacks'; name?: string }
  /** 100 / (100 + ability haste): scales a cooldown. */
  | { t: 'cooldownScale' }
  | { t: 'sum'; args: ValueExpr[] }
  | { t: 'prod'; args: ValueExpr[] }
  | { t: 'clamp'; arg: ValueExpr; min: number | null; max: number | null }
  /** Something the parser did not understand; evaluates to 0. `raw` keeps the source JSON. */
  | { t: 'unparsed'; why: string; raw?: unknown };

export type ValueKind =
  | 'damage' | 'heal' | 'shield'
  /** Crowd control duration, see `ccType`. */
  | 'cc'
  /** Slow strength as a fraction of move speed. */
  | 'slow'
  | 'damageReduction'
  /** Stat granted to the caster / ally, see `buffStat`. */
  | 'buff'
  /** Stat taken from the enemy (armor / MR shred, ...). */
  | 'debuff'
  /** Effect / zone / buff / channel duration. */
  | 'duration'
  /** Time to recast. */
  | 'recastWindow'
  /** Untargetable / CC-immune window. */
  | 'immunity'
  /** Execute threshold as a fraction of the target's max health. */
  | 'execute'
  | 'minionModifier'
  | 'monsterModifier'
  /** Number of hits / ticks / projectiles / stacks. */
  | 'count'
  | 'cooldownRefund' | 'resourceRefund'
  /** Bonus damage / effect of the next / every attack ("on-hit"). */
  | 'onHit'
  | 'range' | 'radius'
  | 'other';

export type CcType =
  | 'stun' | 'root' | 'slow' | 'knockup' | 'knockback' | 'pull' | 'charm' | 'fear' | 'taunt' | 'silence'
  | 'suppression' | 'sleep' | 'blind' | 'polymorph' | 'grounded' | 'stasis' | 'nearsight' | 'disarm' | 'cripple' | 'other';

/** What a damage number means inside the ability (heuristic from its name). `amp` = a percent modifier of other damage (never summed as damage). */
export type ValueRole = 'total' | 'perHit' | 'perTick' | 'perSecond' | 'maxTotal' | 'min' | 'max' | 'bonus' | 'empowered' | 'cap' | 'secondary' | 'amp' | 'perStack';

export interface AbilityValue {
  /** Lower-case key: the calculation or data value name, as used in the tooltip (`totaldamage`). */
  id: string;
  /** Readable label, e.g. "Total Damage". */
  name: string;
  kind: ValueKind;
  expr: ValueExpr;
  /** True when the number is a fraction the UI prints as a percent (0.2 -> 20 %). */
  percent?: boolean;
  /** True for time values in seconds (durations, windows). */
  seconds?: boolean;
  damageType?: DamageType;
  damageTypeSource?: DamageTypeSource;
  role?: ValueRole;
  ccType?: CcType;
  /** Self-buff: the stat it adds (usable as a StatBlock contribution). */
  buffStat?: StatKey;
  /** Heal / shield / buff target. */
  target?: 'self' | 'ally' | 'enemy';
  /** Damage dealt over a time window: the `id` of the duration value ("... over {{ x }} seconds"). */
  overDuration?: string;
  /** The number belongs to the passive part of the tooltip ("Passive: ..."): never a finite active window. */
  passiveEffect?: true;
  /** Built by the parser from other values (e.g. per second x duration). */
  derived?: true;
  /** True for numbers that are only shown in the tooltip (not extra damage on top of the others). */
  tooltipOnly?: boolean;
  /** Sentence fragment of the tooltip around the number (for the UI and for debugging). */
  context?: string;
  /** The parser could not (fully) understand the number: show `raw` and a flag. */
  unparsed?: boolean;
  raw?: unknown;
  note?: string;
}

export type ResourceType = 'mana' | 'energy' | 'health' | 'fury' | 'heat' | 'none' | 'other';

export interface AbilityCost {
  /** Per rank (index 0 = rank 1). */
  values: number[];
  resource: ResourceType;
  /** Display name of the resource ("Mana", "Blood Well", ...). */
  resourceName: string;
  /** Toggles (Singed Q): cost is per second. */
  perSecond: boolean;
  /** Set when the cost is a percentage of the caster's health (values are whole percents as in the data). */
  healthBasis?: 'current' | 'max';
  /** Data Dragon cost template such as "{{ cost }} Mana per Second". */
  text?: string;
}

export interface AbilityIcon {
  /** Data Dragon image (`img/spell/{full}` or `img/passive/{full}`). */
  dd?: { full: string; group: 'spell' | 'passive' };
  /** Community Dragon icon path (lower-case, `.png`), relative to `game/` (forms without a Data Dragon image). */
  cdragon?: string;
}

export interface AbilityCharges {
  /** Max charges per rank (index 0 = rank 1). */
  max: number[];
  /** Seconds to recharge one charge, per rank. */
  rechargeTime: number[];
  /** Recharge is not shortened by ability haste. */
  rechargeIgnoresHaste?: true;
}

/** Aphelios weapon: its auto attack is shown above the weapon's Q. */
export interface AbilityWeaponAttack {
  name: string;
  /** Attack range if the weapon changes it. */
  range?: number;
  /** On-hit effects and damage numbers of the weapon's attack. */
  values: AbilityValue[];
  description?: string;
}

export interface Ability {
  /** Community Dragon spell name (unique inside a champion). */
  id: string;
  slot: AbilitySlot;
  /** Form label (Nidalee "Human" / "Cougar", Gnar "Mini" / "Mega", Aphelios weapon name). Absent for the normal form. */
  group?: string;
  name: string;
  /** Data Dragon tooltip text (HTML-ish, `{{ placeholders }}` refer to `values[].id`). Empty for forms without Data Dragon text. */
  tooltip: string;
  icon: AbilityIcon;
  maxRank: number;
  isToggle: boolean;
  cost: AbilityCost | null;
  /** Cooldown per rank (index 0 = rank 1). Empty for passives without cooldown. */
  cooldown: number[];
  /** `id` of a value that is the cooldown when there is no cooldown array (Aphelios weapon `...QCD`, per champion level). */
  cooldownValueId?: string;
  /** True when ability haste does not shorten the cooldown. */
  cooldownIgnoresHaste?: boolean;
  charges?: AbilityCharges;
  /** Cast range per rank. */
  range?: number[];
  radius?: number[];
  coneDistance?: number;
  coneAngle?: number;
  width?: number;
  missileSpeed?: number;
  /** Wind-up in seconds. */
  castTime?: number;
  /** Fixed channel duration in seconds. */
  channelDuration?: number;
  /** The data says the ability can critically strike (`mRollForCriticalHit`). */
  canCrit?: true;
  /** Applies with / modifies the next or every attack. */
  empoweredAttack?: true;
  values: AbilityValue[];
  /** Aphelios only. */
  weaponAttack?: AbilityWeaponAttack;
  /** Number of `values` flagged `unparsed`. */
  unparsedCount: number;
}

export interface ChampionAbilities {
  version: string;
  /** Community Dragon patch folder actually used ("16.23" or "latest"). */
  patchFolder: string;
  championId: string;
  /** Resource of the champion, from Data Dragon `partype`. */
  resource: ResourceType;
  resourceName: string;
  abilities: Ability[];
  /** Champion numbers Data Dragon lacks (attack damage per level, attack speed ratio). Absent in old cache entries. */
  statOverrides?: { attackDamagePerLevel?: number; attackSpeedRatio?: number };
}
