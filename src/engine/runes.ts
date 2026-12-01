import type { Champion, Rune, RuneTree, StatBlock } from '../types';
import { MAX_LEVEL, MIN_LEVEL, clampLevel } from './champion';
import { emptyStats } from './stats';
import type { StatColorKind } from './runeText';

/**
 * Stat shard values are NOT in Data Dragon, so they are constants (documented exception,
 * see features/runes.md). Wiki values, last shard change V25.22.
 */
export const ADAPTIVE_AD = 5.4;
export const ADAPTIVE_AP = 9;
export const SHARD_ATTACK_SPEED = 0.1;
export const SHARD_ABILITY_HASTE = 8;
export const SHARD_MOVE_SPEED_PERCENT = 0.025;
export const SHARD_HEALTH = 65;
export const SHARD_TENACITY = 0.15;
/** Health Scaling shard: 10 at level 1 up to 200 at level 18 (linear = approximation). */
export const HEALTH_SCALING_MIN = 10;
export const HEALTH_SCALING_MAX = 200;

export interface StatShard {
  id: string;
  name: string;
  description: string;
  /** Data Dragon image path (no version), used with runeIconUrl. */
  icon: string;
}

const STAT_MODS = 'perk-images/StatMods/';

const adaptive: StatShard = { id: 'adaptive', name: 'Adaptive Force', description: '+5.4 Attack Damage or +9 Ability Power (adaptive)', icon: `${STAT_MODS}StatModsAdaptiveForceIcon.png` };
const healthScaling: StatShard = { id: 'healthScaling', name: 'Health Scaling', description: '+10 to 200 bonus health, based on level (approximate: linear)', icon: `${STAT_MODS}StatModsHealthScalingIcon.png` };

/** Three rows: offense, flex, defense. */
export const STAT_SHARDS: StatShard[][] = [
  [
    adaptive,
    { id: 'attackSpeed', name: 'Attack Speed', description: '+10% Attack Speed', icon: `${STAT_MODS}StatModsAttackSpeedIcon.png` },
    { id: 'abilityHaste', name: 'Ability Haste', description: '+8 Ability Haste', icon: `${STAT_MODS}StatModsCDRScalingIcon.png` },
  ],
  [
    adaptive,
    { id: 'moveSpeed', name: 'Move Speed', description: '+2.5% Move Speed', icon: `${STAT_MODS}StatModsMovementSpeedIcon.png` },
    healthScaling,
  ],
  [
    { id: 'health', name: 'Health', description: '+65 Health', icon: `${STAT_MODS}StatModsHealthPlusIcon.png` },
    { id: 'tenacity', name: 'Tenacity and Slow Resist', description: '+15% Tenacity (slow resist is not modelled)', icon: `${STAT_MODS}StatModsTenacityIcon.png` },
    healthScaling,
  ],
];

export interface RunePage {
  primaryTreeId: number | null;
  /** Keystone (slot 0 of the primary tree). */
  keystoneId: number | null;
  /** One per primary slot 1-3; null = not chosen. */
  primaryRuneIds: (number | null)[];
  secondaryTreeId: number | null;
  /** Two picks in pick order (oldest first), nulls last. Must come from different slots 1-3. */
  secondaryRuneIds: (number | null)[];
  /** One per shard row; null = not chosen. */
  shardIds: (string | null)[];
}

export function emptyRunePage(): RunePage {
  return {
    primaryTreeId: null,
    keystoneId: null,
    primaryRuneIds: [null, null, null],
    secondaryTreeId: null,
    secondaryRuneIds: [null, null],
    shardIds: [null, null, null],
  };
}

/** Health Scaling shard value at a level (linear approximation, level clamped to 1..18). */
export function healthScalingAt(level: number): number {
  const n = clampLevel(level);
  return HEALTH_SCALING_MIN + ((HEALTH_SCALING_MAX - HEALTH_SCALING_MIN) * (n - MIN_LEVEL)) / (MAX_LEVEL - MIN_LEVEL);
}

/**
 * Adaptive Force resolves to AP if item bonus AP > bonus AD, AD if bonus AD > AP.
 * On a tie: AP for a Mage (first tag), otherwise AD.
 */
export function adaptiveType(champion: Champion, itemStats: StatBlock): 'ad' | 'ap' {
  if (itemStats.abilityPower > itemStats.attackDamage) return 'ap';
  if (itemStats.attackDamage > itemStats.abilityPower) return 'ad';
  return champion.tags[0] === 'Mage' ? 'ap' : 'ad';
}

const fmt = (n: number): string => String(Number(n.toFixed(1)));
const pct = (f: number): string => fmt(f * 100);

/**
 * Plain-text amount a shard gives right now plus its stat colour kind (null for unknown ids).
 * `adaptive` = resolved type, or null when no champion is chosen (generic text, level ignored).
 */
export function shardAmountText(
  shardId: string,
  level: number,
  adaptiveKind: 'ad' | 'ap' | null,
): { text: string; kind: StatColorKind } | null {
  switch (shardId) {
    case 'adaptive':
      if (adaptiveKind === 'ap') return { text: `+${fmt(ADAPTIVE_AP)} AP (adaptive: AP)`, kind: 'ap' };
      if (adaptiveKind === 'ad') return { text: `+${fmt(ADAPTIVE_AD)} AD (adaptive: AD)`, kind: 'ad' };
      return { text: `+${fmt(ADAPTIVE_AD)} AD or +${fmt(ADAPTIVE_AP)} AP`, kind: 'adaptive' };
    case 'attackSpeed': return { text: `+${pct(SHARD_ATTACK_SPEED)}% Attack Speed`, kind: 'as' };
    case 'abilityHaste': return { text: `+${fmt(SHARD_ABILITY_HASTE)} Ability Haste`, kind: 'haste' };
    case 'moveSpeed': return { text: `+${pct(SHARD_MOVE_SPEED_PERCENT)}% Move Speed`, kind: 'ms' };
    case 'health': return { text: `+${fmt(SHARD_HEALTH)} Health`, kind: 'health' };
    case 'tenacity': return { text: `+${pct(SHARD_TENACITY)}% Tenacity (slow resist not modelled)`, kind: 'status' };
    case 'healthScaling':
      if (adaptiveKind === null) return { text: `+${HEALTH_SCALING_MIN} – ${HEALTH_SCALING_MAX} Health based on level`, kind: 'health' };
      if (Math.round(level) > MAX_LEVEL) return { text: `+${fmt(healthScalingAt(level))} Health (level ${MAX_LEVEL} value, capped)`, kind: 'health' };
      return { text: `+${fmt(healthScalingAt(level))} Health at level ${clampLevel(level)} (linear, approx.)`, kind: 'health' };
    default: return null;
  }
}

/** Stats granted by the chosen shards (null / unknown ids are ignored). */
export function shardStats(shardIds: ReadonlyArray<string | null>, level: number, adaptiveKind: 'ad' | 'ap'): StatBlock {
  const s = emptyStats();
  for (const id of shardIds) {
    switch (id) {
      case 'adaptive':
        if (adaptiveKind === 'ap') s.abilityPower += ADAPTIVE_AP;
        else s.attackDamage += ADAPTIVE_AD;
        break;
      case 'attackSpeed': s.bonusAttackSpeed += SHARD_ATTACK_SPEED; break;
      case 'abilityHaste': s.abilityHaste += SHARD_ABILITY_HASTE; break;
      case 'moveSpeed': s.moveSpeedPercent += SHARD_MOVE_SPEED_PERCENT; break;
      case 'health': s.hp += SHARD_HEALTH; break;
      case 'tenacity': s.tenacity += SHARD_TENACITY; break;
      case 'healthScaling': s.hp += healthScalingAt(level); break;
      default: break;
    }
  }
  return s;
}

/** Revitalize: "Gain 5% Heal and Shield Power" -> 0.05. Null when the text cannot be read. */
export function parseRevitalize(html: string): number | null {
  if (typeof html !== 'string') return null;
  const m = /Gain\s+(\d+(?:\.\d+)?)\s*%\s+Heal\s+and\s+Shield\s+Power/i.exec(plainText(html));
  if (!m) return null;
  const v = parseFloat(m[1]) / 100;
  return Number.isFinite(v) ? v : null;
}

/** Stats of chosen runes that always give a stat (read from longDesc). Unreadable text adds 0. */
export function flatRuneStats(page: RunePage, trees: ReadonlyArray<RuneTree>): StatBlock {
  const out = emptyStats();
  const ids = [page.keystoneId, ...page.primaryRuneIds, ...page.secondaryRuneIds];
  const seen = new Set<number>();
  for (const id of ids) {
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    const rune = findRune(trees, id);
    if (rune?.key === 'Revitalize') out.healShieldPower += parseRevitalize(rune.longDesc) ?? 0;
  }
  return out;
}

export function hasAnyShard(page: RunePage): boolean {
  return page.shardIds.some((id) => id !== null);
}

// ---------------------------------------------------------------------------
// Rune page rules (pure helpers used by the picker)
// ---------------------------------------------------------------------------

const findTree = (trees: ReadonlyArray<RuneTree>, id: number | null): RuneTree | undefined =>
  id === null ? undefined : trees.find((t) => t.id === id);

/** Row index (0 = keystone row) of a rune inside a tree, or -1. */
export function runeSlotIndex(tree: RuneTree, runeId: number): number {
  return tree.slots.findIndex((slot) => slot.some((r) => r.id === runeId));
}

/** Finds a rune by id in any tree. */
export function findRune(trees: ReadonlyArray<RuneTree>, runeId: number | null): Rune | undefined {
  if (runeId === null) return undefined;
  for (const t of trees) for (const slot of t.slots) for (const r of slot) if (r.id === runeId) return r;
  return undefined;
}

/** Replaces the primary tree. Clears the primary picks; clears the secondary tree if it equals the new primary. */
export function setPrimaryTree(page: RunePage, treeId: number): RunePage {
  if (page.primaryTreeId === treeId) return page;
  const sameAsSecondary = page.secondaryTreeId === treeId;
  return {
    ...page,
    primaryTreeId: treeId,
    keystoneId: null,
    primaryRuneIds: [null, null, null],
    secondaryTreeId: sameAsSecondary ? null : page.secondaryTreeId,
    secondaryRuneIds: sameAsSecondary ? [null, null] : page.secondaryRuneIds,
  };
}

/** Sets the secondary tree (clears its picks when it changes). Ignored if equal to the primary tree. */
export function setSecondaryTree(page: RunePage, treeId: number): RunePage {
  if (page.secondaryTreeId === treeId || page.primaryTreeId === treeId) return page;
  return { ...page, secondaryTreeId: treeId, secondaryRuneIds: [null, null] };
}

/**
 * Picks a rune in the primary tree. Row 0 = keystone, rows 1-3 = normal runes.
 * Picking the already chosen rune of that row clears it. Runes not in that row are ignored.
 */
export function pickPrimaryRune(page: RunePage, tree: RuneTree, slotIndex: number, runeId: number): RunePage {
  if (tree.id !== page.primaryTreeId || slotIndex < 0 || slotIndex > 3) return page;
  if (!tree.slots[slotIndex]?.some((r) => r.id === runeId)) return page;
  if (slotIndex === 0) return { ...page, keystoneId: page.keystoneId === runeId ? null : runeId };
  const primaryRuneIds = [...page.primaryRuneIds];
  primaryRuneIds[slotIndex - 1] = primaryRuneIds[slotIndex - 1] === runeId ? null : runeId;
  return { ...page, primaryRuneIds };
}

/**
 * Picks a rune in the secondary tree (rows 1-3 only). A pick in a row that already has a
 * pick replaces it; a pick in a third row drops the oldest pick. Picking a chosen rune clears it.
 */
export function pickSecondaryRune(page: RunePage, tree: RuneTree, runeId: number): RunePage {
  if (tree.id !== page.secondaryTreeId) return page;
  const row = runeSlotIndex(tree, runeId);
  if (row < 1 || row > 3) return page;
  const current = page.secondaryRuneIds.filter((id): id is number => id !== null);
  if (current.includes(runeId)) {
    const rest = current.filter((id) => id !== runeId);
    return { ...page, secondaryRuneIds: [rest[0] ?? null, null] };
  }
  let next = current.filter((id) => runeSlotIndex(tree, id) !== row);
  if (next.length >= 2) next = next.slice(next.length - 1);
  next.push(runeId);
  return { ...page, secondaryRuneIds: [next[0] ?? null, next[1] ?? null] };
}

/** Sets (or, if already chosen, clears) the shard of a row. Unknown ids are ignored. */
export function pickShard(page: RunePage, row: number, shardId: string): RunePage {
  if (!STAT_SHARDS[row]?.some((s) => s.id === shardId)) return page;
  const shardIds = [...page.shardIds];
  shardIds[row] = shardIds[row] === shardId ? null : shardId;
  return { ...page, shardIds };
}

/**
 * True if the page is consistent with the trees (partial pages are fine):
 * secondary tree differs from primary, primary runes sit in their own row, secondary runes
 * come from rows 1-3 of the secondary tree and from different rows, shards match their row.
 */
export function isValidRunePage(page: RunePage, trees: ReadonlyArray<RuneTree>): boolean {
  const primary = findTree(trees, page.primaryTreeId);
  const secondary = findTree(trees, page.secondaryTreeId);
  if (page.primaryTreeId !== null && !primary) return false;
  if (page.secondaryTreeId !== null && !secondary) return false;
  if (page.primaryTreeId !== null && page.primaryTreeId === page.secondaryTreeId) return false;

  if (page.keystoneId !== null && (!primary || runeSlotIndex(primary, page.keystoneId) !== 0)) return false;
  if (page.primaryRuneIds.length !== 3) return false;
  for (let i = 0; i < 3; i++) {
    const id = page.primaryRuneIds[i];
    if (id === null) continue;
    if (!primary || !primary.slots[i + 1]?.some((r) => r.id === id)) return false;
  }

  if (page.secondaryRuneIds.length !== 2) return false;
  const rows = new Set<number>();
  for (const id of page.secondaryRuneIds) {
    if (id === null) continue;
    if (!secondary) return false;
    const row = runeSlotIndex(secondary, id);
    if (row < 1 || row > 3 || rows.has(row)) return false;
    rows.add(row);
  }

  if (page.shardIds.length !== STAT_SHARDS.length) return false;
  return page.shardIds.every((id, row) => id === null || STAT_SHARDS[row].some((s) => s.id === id));
}

/** True if every slot of the page is chosen and the page is valid. */
export function isCompleteRunePage(page: RunePage, trees: ReadonlyArray<RuneTree>): boolean {
  return (
    isValidRunePage(page, trees) &&
    page.primaryTreeId !== null &&
    page.secondaryTreeId !== null &&
    page.keystoneId !== null &&
    page.primaryRuneIds.every((id) => id !== null) &&
    page.secondaryRuneIds.every((id) => id !== null) &&
    page.shardIds.every((id) => id !== null)
  );
}

/** Data Dragon descriptions are HTML with custom tags; returns plain text (never render as HTML). */
export function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}
