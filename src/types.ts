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
