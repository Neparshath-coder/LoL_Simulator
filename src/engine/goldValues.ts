import type { Item, StatBlock, StatKey } from '../types';

/** Gold value of ONE unit of a stat. Percent stats are per 1.0 (= 100 %), i.e. per fraction unit. */
export type GoldValues = Partial<Record<StatKey, number>>;

/**
 * Reference item (by name) and the ONE stat it prices. Order matters: the gold value of the
 * item's other stats (derived by earlier entries, or the fallback default) is subtracted from
 * its cost and the remainder is divided by the target stat amount ("residual" pricing).
 */
export const GOLD_REFERENCES: ReadonlyArray<{ readonly name: string; readonly stat: StatKey }> = [
  // Pure items (no other stats)
  { name: 'Long Sword', stat: 'attackDamage' },
  { name: 'Amplifying Tome', stat: 'abilityPower' },
  { name: 'Cloth Armor', stat: 'armor' },
  { name: 'Null-Magic Mantle', stat: 'magicResist' },
  { name: 'Ruby Crystal', stat: 'hp' },
  { name: 'Sapphire Crystal', stat: 'mana' },
  { name: 'Dagger', stat: 'bonusAttackSpeed' },
  { name: 'Cloak of Agility', stat: 'critChance' },
  { name: 'Boots', stat: 'moveSpeed' },
  { name: 'Glowing Mote', stat: 'abilityHaste' },
  { name: 'Rejuvenation Bead', stat: 'baseHpRegenPercent' },
  { name: 'Faerie Charm', stat: 'baseManaRegenPercent' },
  // Residual items (other stats priced by earlier entries)
  { name: 'Serrated Dirk', stat: 'lethality' },
  { name: 'Vampiric Scepter', stat: 'lifeSteal' },
  { name: 'Last Whisper', stat: 'armorPenPercent' },
  { name: "Sorcerer's Shoes", stat: 'magicPenFlat' },
  { name: 'Blighting Jewel', stat: 'magicPenPercent' },
  { name: 'Gluttonous Greaves', stat: 'omnivamp' },
  { name: 'Forbidden Idol', stat: 'healShieldPower' },
  { name: "Mercury's Treads", stat: 'tenacity' },
  { name: 'Rectrix', stat: 'moveSpeedPercent' },
];

/**
 * Fallback constants (gold per point; percent stats per 1.0) used when a reference item is
 * missing from the loaded data or yields no positive residual. Only formula fallbacks - the
 * real values are re-derived from loaded data. Unvalued: hpRegen, manaRegen, goldPer10,
 * critDamage, attackRange.
 */
export const DEFAULT_GOLD_VALUES: GoldValues = {
  attackDamage: 35,
  abilityPower: 20,
  armor: 20,
  magicResist: 20,
  hp: 8 / 3,
  mana: 1,
  bonusAttackSpeed: 2500,
  critChance: 4000,
  moveSpeed: 12,
  abilityHaste: 50,
  baseHpRegenPercent: 300,
  baseManaRegenPercent: 400,
  lethality: 30,
  lifeSteal: 5357.14,
  armorPenPercent: 4166.67,
  magicPenFlat: 46.67,
  magicPenPercent: 4615.38,
  omnivamp: 14000,
  healShieldPower: 5000,
  tenacity: 1033.33,
  moveSpeedPercent: 6250,
};

export type GoldFallbackReason = 'item-missing' | 'stat-missing' | 'non-positive';

/** A stat whose gold value is the hard-coded default because its reference item is out of date. */
export interface GoldValueFallback {
  stat: StatKey;
  referenceName: string;
  /** item-missing: no item with that name; stat-missing: item lacks the stat; non-positive: cost/residual <= 0. */
  reason: GoldFallbackReason;
  /** The default value actually used in `values`. */
  fallbackValue: number;
}

/**
 * A stat whose value WAS derived from its reference item (so `values[stat]` is the derived one),
 * but the residual subtracted other stats that are themselves on a fallback, so it is approximate.
 */
export interface GoldValueApproximation {
  stat: StatKey;
  referenceName: string;
  /** All stats whose value is out of date or not yet derived (superset of `notDerived`). */
  dependsOn: StatKey[];
  /** Subset of `dependsOn` priced by default only because no earlier reference derived them (ordering/new stat). */
  notDerived: StatKey[];
  derivedValue: number;
}

export interface GoldValueReport {
  values: GoldValues;
  fallbacks: GoldValueFallback[];
  approximations: GoldValueApproximation[];
}

type RefItem = Pick<Item, 'name' | 'gold' | 'stats'>;

/** Derive gold-per-point from reference items and report every reference that is out of date. */
export function deriveGoldValuesReport(items: ReadonlyArray<RefItem>): GoldValueReport {
  const values: GoldValues = { ...DEFAULT_GOLD_VALUES };
  const fallbacks: GoldValueFallback[] = [];
  const approximations: GoldValueApproximation[] = [];
  const onFallback = new Set<StatKey>();
  const derived = new Set<StatKey>();
  const fail = (ref: (typeof GOLD_REFERENCES)[number], reason: GoldFallbackReason) => {
    onFallback.add(ref.stat);
    fallbacks.push({ stat: ref.stat, referenceName: ref.name, reason, fallbackValue: DEFAULT_GOLD_VALUES[ref.stat] ?? 0 });
  };
  for (const ref of GOLD_REFERENCES) {
    const item = items.find((i) => i.name === ref.name);
    if (!item) { fail(ref, 'item-missing'); continue; }
    const amount = item.stats[ref.stat];
    if (!(amount > 0)) { fail(ref, 'stat-missing'); continue; }
    if (!(item.gold.total > 0)) { fail(ref, 'non-positive'); continue; }
    let others = 0;
    const dependsOn: StatKey[] = [];
    const notDerived: StatKey[] = [];
    for (const key of Object.keys(item.stats) as StatKey[]) {
      if (key === ref.stat) continue;
      const v = values[key];
      if (v !== undefined && item.stats[key] !== 0) {
        others += item.stats[key] * v;
        if (!derived.has(key)) {
          dependsOn.push(key);
          if (!onFallback.has(key)) notDerived.push(key);
        } else if (approximations.some((a) => a.stat === key)) dependsOn.push(key);
      }
    }
    const residual = item.gold.total - others;
    if (!(residual > 0)) { fail(ref, 'non-positive'); continue; }
    values[ref.stat] = residual / amount;
    derived.add(ref.stat);
    if (dependsOn.length > 0) {
      approximations.push({ stat: ref.stat, referenceName: ref.name, dependsOn, notDerived, derivedValue: values[ref.stat]! });
    }
  }
  return { values, fallbacks, approximations };
}

/** Derive gold-per-point from reference items present in `items` (falls back to defaults). */
export function deriveGoldValues(items: ReadonlyArray<RefItem>): GoldValues {
  return deriveGoldValuesReport(items).values;
}

/**
 * Stats of `item` (non-zero amount) whose gold value is out of date: on a fallback or
 * approximate. Empty means the item's efficiency is fully based on current data.
 */
export function outdatedStatsOf(item: Pick<Item, 'stats'>, report: Pick<GoldValueReport, 'fallbacks' | 'approximations'>): StatKey[] {
  const affected = new Set<StatKey>([...report.fallbacks.map((f) => f.stat), ...report.approximations.map((a) => a.stat)]);
  return [...affected].filter((k) => item.stats[k] !== 0);
}

/** Σ stat × goldPerPoint over valued stats. */
export function statGoldValue(stats: StatBlock, values: GoldValues): number {
  let sum = 0;
  for (const key of Object.keys(values) as StatKey[]) {
    const v = values[key];
    if (v !== undefined) sum += stats[key] * v;
  }
  return sum;
}

/** Stats-only gold efficiency in percent (100 = fairly priced). 0 for free items. */
export function goldEfficiency(item: Pick<Item, 'stats' | 'gold'>, values: GoldValues): number {
  if (item.gold.total <= 0) return 0;
  return (statGoldValue(item.stats, values) / item.gold.total) * 100;
}

/**
 * Stats-only gold efficiency including permanent item-only passive stats (see itemOnlyPassiveStats).
 * Passive stats without a gold value (regen, basic / ultimate / summoner haste) change nothing.
 */
export function goldEfficiencyWithPassives(item: Pick<Item, 'stats' | 'gold'>, passive: StatBlock, values: GoldValues): number {
  if (item.gold.total <= 0) return 0;
  return ((statGoldValue(item.stats, values) + statGoldValue(passive, values)) / item.gold.total) * 100;
}
