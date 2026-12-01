import type { Champion, Item } from '../types';
import { mergeItemStats, parseDataDragonStats, parseDescriptionStats } from '../engine/itemParser';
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
    raw.inStore !== false &&
    !raw.requiredChampion &&
    !raw.requiredAlly
  );
}

export function normalizeItem(id: string, raw: RawItem): Item {
  const description = raw.description ?? '';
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
  };
}

/** Filters to buyable SR items, normalises, and de-duplicates by name (lowest numeric id wins). */
export function normalizeItems(data: Record<string, RawItem>): Item[] {
  const byName = new Map<string, Item>();
  const ids = Object.keys(data).sort((a, b) => Number(a) - Number(b));
  for (const id of ids) {
    const raw = data[id];
    if (Number(id) > MAX_SR_ITEM_ID || !isBuyableOnSummonersRift(raw)) continue;
    if (byName.has(raw.name)) continue;
    byName.set(raw.name, normalizeItem(id, raw));
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}
