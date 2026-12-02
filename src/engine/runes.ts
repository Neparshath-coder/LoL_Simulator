import type { Champion, Rune, RuneTree, StatBlock } from '../types';
import { MAX_LEVEL, MIN_LEVEL, clampLevel } from './champion';
import { emptyStats } from './stats';
import type { StatColorKind } from './runeText';

/** Adaptive Force gives AD = AP x this ratio (formula constant, also used by Conqueror / Gathering Storm). */
export const ADAPTIVE_AD_PER_AP = 0.6;

/** Numeric values of the stat shards. Read from Community Dragon perks.json, see parseShardValues. */
export interface ShardValues {
  /** Adaptive Force as AP; the AD equivalent is adaptiveAP x ADAPTIVE_AD_PER_AP. */
  adaptiveAP: number;
  /** Fraction (0.1 = 10%). */
  attackSpeed: number;
  abilityHaste: number;
  /** Fraction (0.025 = 2.5%). */
  moveSpeedPercent: number;
  /** Health Scaling shard: value at level 1 and at level 18. */
  healthScalingMin: number;
  healthScalingMax: number;
  health: number;
  /** Fraction (0.15 = 15%). */
  tenacity: number;
}

/** Used for every field Community Dragon does not deliver (documented exception, see features/runes.md). Patch 16.23. */
export const FALLBACK_SHARD_VALUES: ShardValues = {
  adaptiveAP: 9,
  attackSpeed: 0.1,
  abilityHaste: 8,
  moveSpeedPercent: 0.025,
  healthScalingMin: 10,
  healthScalingMax: 180,
  health: 65,
  tenacity: 0.15,
};

export type ShardValueKey = keyof ShardValues;

/** Where the numbers come from: the exact patch folder, Community Dragon `latest` (no folder for this patch yet), or constants. */
export type ShardSource = 'patch' | 'latest' | 'fallback';

/** Shard values plus where they come from and which fields were read from data (false = constant fallback). */
export interface ShardData {
  source: ShardSource;
  values: ShardValues;
  fromData: Record<ShardValueKey, boolean>;
}

export const FALLBACK_SHARD_DATA: ShardData = {
  source: 'fallback',
  values: FALLBACK_SHARD_VALUES,
  fromData: {
    adaptiveAP: false, attackSpeed: false, abilityHaste: false, moveSpeedPercent: false,
    healthScalingMin: false, healthScalingMax: false, health: false, tenacity: false,
  },
};

/** Community Dragon perk ids of the shards. */
export const SHARD_PERK_IDS = {
  adaptive: 5008, attackSpeed: 5005, abilityHaste: 5007, moveSpeed: 5010, healthScaling: 5001, health: 5011, tenacity: 5013,
} as const;

function perkText(perks: ReadonlyArray<unknown>, id: number): string {
  for (const p of perks) {
    if (typeof p === 'object' && p !== null && (p as { id?: unknown }).id === id) {
      const d = (p as { longDesc?: unknown }).longDesc;
      return typeof d === 'string' ? plainText(d).trim() : '';
    }
  }
  return '';
}

const NUM = '(\\d+(?:\\.\\d+)?)';

/** First capture group of `re` as a positive number, else null. */
function positive(text: string, re: RegExp): number | null {
  const m = re.exec(text);
  if (!m) return null;
  const v = parseFloat(m[1]);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * Reads the shard numbers from the Community Dragon perks.json array (longDesc, e.g. "+9 Adaptive Force",
 * "+10-180 Health (based on level)"). Every field is parsed on its own; unreadable ones keep the fallback constant.
 */
export function parseShardValues(perks: unknown): ShardData {
  const list: ReadonlyArray<unknown> = Array.isArray(perks) ? perks : [];
  const values: ShardValues = { ...FALLBACK_SHARD_VALUES };
  const fromData = { ...FALLBACK_SHARD_DATA.fromData };
  const set = (key: ShardValueKey, v: number | null, scale = 1) => {
    if (v === null) return;
    // Rounded so that percent values do not carry float noise (10 * 0.01).
    values[key] = Number((v * scale).toFixed(6));
    fromData[key] = true;
  };
  const text = (id: number) => perkText(list, id);
  set('adaptiveAP', positive(text(SHARD_PERK_IDS.adaptive), new RegExp(`^\\+${NUM}\\s+Adaptive Force`, 'i')));
  set('attackSpeed', positive(text(SHARD_PERK_IDS.attackSpeed), new RegExp(`^\\+${NUM}\\s*%\\s+Attack Speed`, 'i')), 0.01);
  set('abilityHaste', positive(text(SHARD_PERK_IDS.abilityHaste), new RegExp(`^\\+${NUM}\\s+Ability Haste`, 'i')));
  set('moveSpeedPercent', positive(text(SHARD_PERK_IDS.moveSpeed), new RegExp(`^\\+${NUM}\\s*%\\s+Move Speed`, 'i')), 0.01);
  set('health', positive(text(SHARD_PERK_IDS.health), new RegExp(`^\\+${NUM}\\s+Health`, 'i')));
  set('tenacity', positive(text(SHARD_PERK_IDS.tenacity), new RegExp(`^\\+${NUM}\\s*%\\s+Tenacity`, 'i')), 0.01);
  const hs = new RegExp(`^\\+${NUM}\\s*-\\s*${NUM}\\s+Health`, 'i').exec(text(SHARD_PERK_IDS.healthScaling));
  if (hs) {
    const lo = parseFloat(hs[1]);
    const hi = parseFloat(hs[2]);
    if (lo > 0 && hi >= lo) {
      set('healthScalingMin', lo);
      set('healthScalingMax', hi);
    }
  }
  return { source: Object.values(fromData).some(Boolean) ? 'patch' : 'fallback', values, fromData };
}

/** True when every shard value was read from data. */
export function allShardValuesFromData(data: ShardData): boolean {
  return Object.values(data.fromData).every(Boolean);
}

/** Adaptive AD for an AP value, rounded so that e.g. 9 AP is exactly 5.4 AD. */
export function adaptiveAdFromAp(ap: number): number {
  return Number((ap * ADAPTIVE_AD_PER_AP).toFixed(6));
}

const fmt = (n: number): string => String(Number(n.toFixed(1)));
const pct = (f: number): string => fmt(f * 100);

export interface StatShard {
  id: string;
  name: string;
  /** Data Dragon image path (no version), used with runeIconUrl. */
  icon: string;
}

const STAT_MODS = 'perk-images/StatMods/';

const adaptive: StatShard = { id: 'adaptive', name: 'Adaptive Force', icon: `${STAT_MODS}StatModsAdaptiveForceIcon.png` };
const healthScaling: StatShard = { id: 'healthScaling', name: 'Health Scaling', icon: `${STAT_MODS}StatModsHealthScalingIcon.png` };

/** Three rows: offense, flex, defense. */
export const STAT_SHARDS: StatShard[][] = [
  [
    adaptive,
    { id: 'attackSpeed', name: 'Attack Speed', icon: `${STAT_MODS}StatModsAttackSpeedIcon.png` },
    { id: 'abilityHaste', name: 'Ability Haste', icon: `${STAT_MODS}StatModsCDRScalingIcon.png` },
  ],
  [
    adaptive,
    { id: 'moveSpeed', name: 'Move Speed', icon: `${STAT_MODS}StatModsMovementSpeedIcon.png` },
    healthScaling,
  ],
  [
    { id: 'health', name: 'Health', icon: `${STAT_MODS}StatModsHealthPlusIcon.png` },
    { id: 'tenacity', name: 'Tenacity and Slow Resist', icon: `${STAT_MODS}StatModsTenacityIcon.png` },
    healthScaling,
  ],
];

/** Fields of ShardValues a shard id depends on. */
const SHARD_FIELDS: Record<string, ShardValueKey[]> = {
  adaptive: ['adaptiveAP'], attackSpeed: ['attackSpeed'], abilityHaste: ['abilityHaste'], moveSpeed: ['moveSpeedPercent'],
  health: ['health'], tenacity: ['tenacity'], healthScaling: ['healthScalingMin', 'healthScalingMax'],
};

/** True when every number of the shard was read from data (false = constant fallback; unknown ids false). */
export function shardFromData(shardId: string, data: ShardData): boolean {
  const keys = SHARD_FIELDS[shardId];
  return !!keys && keys.every((k) => data.fromData[k]);
}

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
export function healthScalingAt(level: number, values: ShardValues = FALLBACK_SHARD_VALUES): number {
  const n = clampLevel(level);
  return values.healthScalingMin + ((values.healthScalingMax - values.healthScalingMin) * (n - MIN_LEVEL)) / (MAX_LEVEL - MIN_LEVEL);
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

/**
 * Plain-text amount a shard gives right now plus its stat colour kind (null for unknown ids).
 * `adaptive` = resolved type, or null when no champion is chosen (generic text, level ignored).
 */
export function shardAmountText(
  shardId: string,
  level: number,
  adaptiveKind: 'ad' | 'ap' | null,
  values: ShardValues = FALLBACK_SHARD_VALUES,
): { text: string; kind: StatColorKind } | null {
  switch (shardId) {
    case 'adaptive':
      if (adaptiveKind === 'ap') return { text: `+${fmt(values.adaptiveAP)} AP (adaptive: AP)`, kind: 'ap' };
      if (adaptiveKind === 'ad') return { text: `+${fmt(values.adaptiveAP * ADAPTIVE_AD_PER_AP)} AD (adaptive: AD)`, kind: 'ad' };
      return { text: `+${fmt(values.adaptiveAP * ADAPTIVE_AD_PER_AP)} AD or +${fmt(values.adaptiveAP)} AP`, kind: 'adaptive' };
    case 'attackSpeed': return { text: `+${pct(values.attackSpeed)}% Attack Speed`, kind: 'as' };
    case 'abilityHaste': return { text: `+${fmt(values.abilityHaste)} Ability Haste`, kind: 'haste' };
    case 'moveSpeed': return { text: `+${pct(values.moveSpeedPercent)}% Move Speed`, kind: 'ms' };
    case 'health': return { text: `+${fmt(values.health)} Health`, kind: 'health' };
    case 'tenacity': return { text: `+${pct(values.tenacity)}% Tenacity (slow resist not modelled)`, kind: 'status' };
    case 'healthScaling':
      if (adaptiveKind === null) return { text: `+${fmt(values.healthScalingMin)} – ${fmt(values.healthScalingMax)} Health based on level`, kind: 'health' };
      if (Math.round(level) > MAX_LEVEL) return { text: `+${fmt(healthScalingAt(level, values))} Health (level ${MAX_LEVEL} value, capped)`, kind: 'health' };
      return { text: `+${fmt(healthScalingAt(level, values))} Health at level ${clampLevel(level)} (linear, approx.)`, kind: 'health' };
    default: return null;
  }
}

/** Stats granted by the chosen shards (null / unknown ids are ignored). */
export function shardStats(shardIds: ReadonlyArray<string | null>, level: number, adaptiveKind: 'ad' | 'ap', values: ShardValues = FALLBACK_SHARD_VALUES): StatBlock {
  const s = emptyStats();
  for (const id of shardIds) {
    switch (id) {
      case 'adaptive':
        if (adaptiveKind === 'ap') s.abilityPower += values.adaptiveAP;
        else s.attackDamage += adaptiveAdFromAp(values.adaptiveAP);
        break;
      case 'attackSpeed': s.bonusAttackSpeed += values.attackSpeed; break;
      case 'abilityHaste': s.abilityHaste += values.abilityHaste; break;
      case 'moveSpeed': s.moveSpeedPercent += values.moveSpeedPercent; break;
      case 'health': s.hp += values.health; break;
      case 'tenacity': s.tenacity += values.tenacity; break;
      case 'healthScaling': s.hp += healthScalingAt(level, values); break;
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

/**
 * Revitalize low-health bonus: "Heals and shields you cast or receive are 10% stronger on targets below 40% health."
 * -> { amp: 0.10, threshold: 0.40 } (fractions). Null when the text cannot be read.
 */
export function parseRevitalizeLowHealth(html: string): { amp: number; threshold: number } | null {
  if (typeof html !== 'string') return null;
  const m = /(?:heals?\s+and\s+shields?|shields?\s+and\s+heals?)[^.]*?(\d+(?:\.\d+)?)\s*%\s+stronger[^.]*?below\s+(\d+(?:\.\d+)?)\s*%\s+health/i.exec(plainText(html));
  if (!m) return null;
  const amp = parseFloat(m[1]) / 100;
  const threshold = parseFloat(m[2]) / 100;
  return Number.isFinite(amp) && Number.isFinite(threshold) && amp > 0 && threshold > 0 ? { amp, threshold } : null;
}

/** Revitalize low-health amp of the rune page (0 when Revitalize is not chosen or its text is unreadable). */
export function revitalizeLowHealthAmp(page: RunePage, trees: ReadonlyArray<RuneTree>): number {
  const ids = [page.keystoneId, ...page.primaryRuneIds, ...page.secondaryRuneIds];
  for (const id of ids) {
    if (id === null) continue;
    const rune = findRune(trees, id);
    if (rune?.key === 'Revitalize') return parseRevitalizeLowHealth(rune.longDesc)?.amp ?? 0;
  }
  return 0;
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
