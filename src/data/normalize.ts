import { normalizeSearch } from '../engine/fuzzySearch';
import type { Champion, Item, Role, RoleQuestData, Rune, RuneTree } from '../types';
import { mergeItemStats, parseDataDragonStats, parseDescriptionStats } from '../engine/itemParser';
import { parseMidBonusPercent } from '../engine/roles';
import { emptyStats } from '../engine/stats';

/** Subset of the raw Data Dragon shapes we read. */
export interface RawChampion {
  id: string;
  key: string;
  name: string;
  title: string;
  tags?: string[];
  image: { full: string };
  stats: Record<string, number>;
}

export interface RawItem {
  name: string;
  description?: string;
  /** Colloquial names separated by ';', e.g. ";brk;bork;botrk". */
  colloq?: string;
  gold: { base: number; total: number; sell: number; purchasable: boolean };
  stats?: Record<string, number>;
  tags?: string[];
  from?: string[];
  into?: string[];
  image: { full: string };
  maps?: Record<string, boolean>;
  inStore?: boolean;
  requiredChampion?: string;
  requiredAlly?: string;
  /** Item id this item is a special (non-recipe) transformation of, e.g. Muramana -> Manamune. */
  specialRecipe?: number;
}

const n = (v: number | undefined): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function normalizeChampion(raw: RawChampion): Champion {
  const s = raw.stats;
  return {
    id: raw.id,
    key: raw.key,
    name: raw.name,
    title: raw.title,
    tags: raw.tags ?? [],
    image: raw.image.full,
    stats: {
      base: {
        hp: n(s.hp), mana: n(s.mp), hpRegen: n(s.hpregen), manaRegen: n(s.mpregen),
        armor: n(s.armor), magicResist: n(s.spellblock), attackDamage: n(s.attackdamage),
        attackSpeed: n(s.attackspeed), moveSpeed: n(s.movespeed), attackRange: n(s.attackrange),
        critChance: n(s.crit),
      },
      perLevel: {
        hp: n(s.hpperlevel), mana: n(s.mpperlevel), hpRegen: n(s.hpregenperlevel),
        manaRegen: n(s.mpregenperlevel), armor: n(s.armorperlevel),
        magicResist: n(s.spellblockperlevel), attackDamage: n(s.attackdamageperlevel),
        // Data Dragon gives percent points (2.5 = 2.5 %); we store a fraction.
        attackSpeed: n(s.attackspeedperlevel) / 100,
      },
    },
  };
}

export function normalizeChampions(data: Record<string, RawChampion>): Champion[] {
  return Object.values(data)
    .map(normalizeChampion)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Data Dragon ids >= 100000 are mode-specific copies (Swiftplay/Arena variants such as
 * 323075 Thornmail or 667101 Gambler's Blade). Real Summoner's Rift items are < 100000
 * (verified against live item.json: highest real id is 8020).
 */
export const MAX_SR_ITEM_ID = 99999;

export function isBuyableOnSummonersRift(raw: RawItem): boolean {
  return (
    raw.gold?.purchasable === true &&
    raw.gold.total > 0 &&
    raw.maps?.['11'] === true &&
    // ARAM-only items (Guardian's Horn, Cappa Juice, ...) are on map 12 but not on map 453 (Aram: Mayhem copies keep both).
    !(raw.maps?.['12'] === true && raw.maps?.['453'] !== true) &&
    raw.inStore !== false &&
    !raw.requiredChampion &&
    !raw.requiredAlly
  );
}

/**
 * Manaflow tear items transform into a fully stacked version that is not purchasable
 * ("Transforms into X at 360 max Mana" in the base item's text). Data driven: the raw item
 * has `specialRecipe` = base id, is on Summoner's Rift, and the buyable base item names it.
 * Returns the base item id, or undefined (support/quest specialRecipe items never match).
 */
export function transformsFromTear(id: string, raw: RawItem, all: Record<string, RawItem>): string | undefined {
  if (Number(id) > MAX_SR_ITEM_ID || raw.maps?.['11'] !== true || typeof raw.specialRecipe !== 'number') return undefined;
  const baseId = String(raw.specialRecipe);
  const base = all[baseId];
  if (!base || !isBuyableOnSummonersRift(base)) return undefined;
  const text = (base.description ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  const name = raw.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`Transforms into\\s+${name}\\s+at\\s+[\\d.]+\\s+max Mana`, 'i').test(text) ? baseId : undefined;
}

/**
 * Detects which role's quest reward unlocks an item, from the item graph (no id lists):
 * - Mid: built from a tier 2 boots item (tagged Boots, itself built from something) = tier 3 boots.
 * - Support: World Atlas (buyable, GoldPer + Lane, no `from`) and items built from an item tagged GoldPer + Lane.
 * - Jungle: tagged Jungle but not Lane (jungle pets; potions/trinkets carry both tags).
 * `all` is the full raw record, since `from` items are often not purchasable.
 */
export function roleLockFor(_id: string, raw: RawItem, all: Record<string, RawItem>): Role | undefined {
  for (const fromId of raw.from ?? []) {
    const f = all[fromId];
    if (!f) continue;
    const ftags = f.tags ?? [];
    if (ftags.includes('Boots') && (f.from?.length ?? 0) > 0) return 'mid';
    if (ftags.includes('GoldPer') && ftags.includes('Lane')) return 'support';
  }
  const tags = raw.tags ?? [];
  // World Atlas: the buyable support item itself (GoldPer + Lane, built from nothing).
  if (raw.gold?.purchasable === true && tags.includes('GoldPer') && tags.includes('Lane') && (raw.from?.length ?? 0) === 0) return 'support';
  if (tags.includes('Jungle') && !tags.includes('Lane')) return 'jungle';
  return undefined;
}

/** Tier 3 boots (Mid) and World Atlas (Support): pickable with role None, picking switches the role. */
export function isRoleTrigger(raw: RawItem, roleLock: Role | undefined): boolean {
  return roleLock === 'mid' || (roleLock === 'support' && (raw.from?.length ?? 0) === 0);
}

/**
 * Starter items: no `from`, tagged Lane or Jungle, and everything it builds into is built only from this item
 * (so Doran's items, Dark Seal, Cull, jungle pets and World Atlas, but not Long Sword). `all` is the full raw record.
 */
export function isStarter(id: string, raw: RawItem, all: Record<string, RawItem>): boolean {
  if ((raw.from?.length ?? 0) > 0) return false;
  const tags = raw.tags ?? [];
  if (!tags.includes('Lane') && !tags.includes('Jungle')) return false;
  return (raw.into ?? []).every((intoId) => (all[intoId]?.from ?? []).every((f) => f === id));
}

/** Search aliases from `colloq`: split on ';', normalised, empty and duplicate entries dropped. */
export function itemAliases(colloq: string | undefined): string[] {
  const out: string[] = [];
  for (const part of (colloq ?? '').split(';')) {
    const a = normalizeSearch(part);
    if (a !== '' && !out.includes(a)) out.push(a);
  }
  return out;
}

export function normalizeItem(id: string, raw: RawItem, roleLock?: Role, transformsFrom?: string, starter = false): Item {
  const description = raw.description ?? '';
  const aliases = itemAliases(raw.colloq);
  return {
    id,
    name: raw.name,
    gold: { total: raw.gold.total, base: raw.gold.base, sell: raw.gold.sell },
    stats: mergeItemStats(
      parseDataDragonStats(raw.stats),
      parseDescriptionStats(description),
      emptyStats(),
    ),
    tags: raw.tags ?? [],
    from: raw.from ?? [],
    into: raw.into ?? [],
    image: raw.image.full,
    description,
    ...(roleLock ? { roleLock } : {}),
    ...(transformsFrom ? { transformsFrom } : {}),
    ...(isRoleTrigger(raw, roleLock) ? { roleTrigger: true as const } : {}),
    ...(starter ? { starter: true as const } : {}),
    ...(aliases.length > 0 ? { aliases } : {}),
  };
}

/** Filters to buyable SR items, normalises, and de-duplicates by name (lowest numeric id wins). */
export function normalizeItems(data: Record<string, RawItem>): Item[] {
  const byName = new Map<string, Item>();
  const ids = Object.keys(data).sort((a, b) => Number(a) - Number(b));
  for (const id of ids) {
    const raw = data[id];
    if (Number(id) > MAX_SR_ITEM_ID) continue;
    const transformsFrom = transformsFromTear(id, raw, data);
    if (!transformsFrom && !isBuyableOnSummonersRift(raw)) continue;
    if (byName.has(raw.name)) continue;
    // Transformed items are never role locked (they carry no `from`, but guard anyway).
    byName.set(raw.name, normalizeItem(id, raw, transformsFrom ? undefined : roleLockFor(id, raw, data), transformsFrom, !transformsFrom && isStarter(id, raw, data)));
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function normalizeRune(raw: unknown): Rune | null {
  if (!isObj(raw)) return null;
  const id = num(raw.id);
  const key = str(raw.key);
  const name = str(raw.name);
  const icon = str(raw.icon);
  if (id === null || key === null || name === null || icon === null) return null;
  return { id, key, name, icon, shortDesc: str(raw.shortDesc) ?? '', longDesc: str(raw.longDesc) ?? '' };
}

/** In-game tree order; Data Dragon lists them differently. Unknown keys go last in file order. */
const RUNE_TREE_ORDER = ['Precision', 'Domination', 'Sorcery', 'Resolve', 'Inspiration'];

/**
 * runesReforged.json -> RuneTree[]. Sorted into the in-game order (Precision, Domination, Sorcery,
 * Resolve, Inspiration; unknown keys last in file order); skips malformed trees, slots and runes.
 * Slot 0 of every tree is the keystone row (by position).
 */
export function normalizeRuneTrees(raw: unknown): RuneTree[] {
  if (!Array.isArray(raw)) return [];
  const trees: RuneTree[] = [];
  for (const t of raw) {
    if (!isObj(t) || !Array.isArray(t.slots)) continue;
    const id = num(t.id);
    const key = str(t.key);
    const name = str(t.name);
    const icon = str(t.icon);
    if (id === null || key === null || name === null || icon === null) continue;
    const slots: Rune[][] = [];
    for (const slot of t.slots) {
      if (!isObj(slot) || !Array.isArray(slot.runes)) continue;
      const runes = slot.runes.map(normalizeRune).filter((r): r is Rune => r !== null);
      slots.push(runes);
    }
    trees.push({ id, key, name, icon, slots });
  }
  const rank = (key: string): number => {
    const i = RUNE_TREE_ORDER.indexOf(key);
    return i === -1 ? RUNE_TREE_ORDER.length : i;
  };
  return trees
    .map((tree, index) => ({ tree, index }))
    .sort((a, b) => rank(a.tree.key) - rank(b.tree.key) || a.index - b.index)
    .map((e) => e.tree);
}

const stripTags = (html: string): string =>
  html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

const BULLET = '•';

/** The bullet lines after "Rewards", tags stripped. */
export function parseRewardLines(description: string): string[] {
  const text = stripTags(description);
  const idx = text.search(/Rewards/i);
  if (idx < 0) return [];
  return text
    .slice(idx)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.startsWith(BULLET))
    .map((l) => l.slice(BULLET.length).trim())
    .filter((l) => l.length > 0);
}

const QUEST_ROLES: ReadonlyArray<[Exclude<Role, 'none'>, RegExp]> = [
  ['top', /^top( lane)? quest( reward)?$/i],
  ['jungle', /^jungle quest( reward)?$/i],
  ['mid', /^mid( lane)? quest( reward)?$/i],
  ['bot', /^bot( lane)? quest( reward)?$/i],
  ['support', /^support quest( reward)?$/i],
];

/** Reads the role quest descriptor items (not purchasable) into reward lines and the Mid percentage. */
export function normalizeRoleQuests(data: Record<string, RawItem>): RoleQuestData {
  const rewards: RoleQuestData['rewards'] = { top: [], jungle: [], mid: [], bot: [], support: [] };
  let midText = '';
  const ids = Object.keys(data).sort((a, b) => Number(a) - Number(b));
  for (const [role, re] of QUEST_ROLES) {
    let found: string[] = [];
    let foundText = '';
    // Prefer "... Quest Reward" items with a non-empty reward list, then plain "... Quest" items.
    for (const wantReward of [true, false]) {
      for (const id of ids) {
        const raw = data[id];
        const name = (raw?.name ?? '').trim();
        if (!re.test(name) || /reward$/i.test(name) !== wantReward) continue;
        const lines = parseRewardLines(raw.description ?? '');
        if (lines.length > 0) { found = lines; foundText = raw.description ?? ''; break; }
      }
      if (found.length > 0) break;
    }
    rewards[role] = found;
    if (role === 'mid') midText = found.length > 0 ? found.join(' ') : foundText;
  }
  return { midBonusPercent: parseMidBonusPercent(midText), rewards };
}
