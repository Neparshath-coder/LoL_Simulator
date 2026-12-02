/**
 * Build rules for items: at most one item per percent penetration group. Groups come from the Data Dragon stats and
 * description text, never from item ids. See features/build-calculator.md ("Penetration groups").
 */
import type { Item } from '../types';
import { plainText } from './runes';

export type PenGroup = 'armor' | 'magic';

const ARMOR_PEN_RE = /\d+(?:\.\d+)?\s*%\s*armor penetration/i;
const MAGIC_PEN_RE = /\d+(?:\.\d+)?\s*%\s*(?:armor penetration and\s+)?magic penetration/i;
const ARMOR_REDUCE_RE = /\barmor by \d+(?:\.\d+)?\s*%/i;
const MAGIC_REDUCE_RE = /\bmagic resist(?:ance)? by \d+(?:\.\d+)?\s*%/i;
const REDUCE_VERB_RE = /\breduc/i;

const cache = new WeakMap<Item, PenGroup[]>();

/** The penetration groups an item belongs to (empty for boots and for flat penetration only). Memoised per item. */
export function penGroups(item: Item): PenGroup[] {
  const cached = cache.get(item);
  if (cached) return cached;
  const groups: PenGroup[] = [];
  if (!item.tags.includes('Boots')) {
    const text = plainText(item.description);
    const sentences = text.split(/[.!?]\s+/);
    const reduces = (re: RegExp) => sentences.some((s) => REDUCE_VERB_RE.test(s) && re.test(s));
    if (item.stats.armorPenPercent > 0 || ARMOR_PEN_RE.test(text) || reduces(ARMOR_REDUCE_RE)) groups.push('armor');
    if (item.stats.magicPenPercent > 0 || MAGIC_PEN_RE.test(text) || reduces(MAGIC_REDUCE_RE)) groups.push('magic');
  }
  cache.set(item, groups);
  return groups;
}

/**
 * Exclusive passive names (game rule names, not patch numbers): two items sharing one cannot be in the same build.
 * Documented in features/build-calculator.md. Awe, Helping Hand, Harmony and boots passives are deliberately not exclusive. A stacked tear item has no Manaflow in its description, so it falls out of the rule.
 */
const EXCLUSIVE_PASSIVES = [
  'Lifeline', 'Annul', 'Cleave', 'Time Stop', 'Spellblade', 'Manaflow', 'Glory', 'Eternity', 'Momentum', 'Immolate', 'Jungle Companions',
  'Quicksilver', 'Thorns', 'Grievous Wounds',
];
const EXCLUSIVE_KEYS = new Set(EXCLUSIVE_PASSIVES.map((n) => n.toLowerCase()));
const PASSIVE_TAG_RE = /<(passive|active)>([\s\S]*?)<\/\1>/gi;

const passiveCache = new WeakMap<Item, string[]>();

/** The exclusive passive names in an item's description, as written there (deduplicated). Memoised per item. */
export function exclusivePassives(item: Item): string[] {
  const cached = passiveCache.get(item);
  if (cached) return cached;
  const found = new Map<string, string>();
  for (const m of item.description.matchAll(PASSIVE_TAG_RE)) {
    const name = plainText(m[2]).trim().replace(/:$/, '').trim();
    const key = name.toLowerCase();
    if (EXCLUSIVE_KEYS.has(key) && !found.has(key)) found.set(key, name);
  }
  const result = [...found.values()];
  passiveCache.set(item, result);
  return result;
}

/**
 * Starter items that are not limited to one per build (owner decision; Data Dragon has no field separating them from
 * Doran's items). Matched case-insensitively on the item name.
 */
export const STARTER_RULE_EXEMPT: ReadonlyArray<string> = ['Cull', 'Dark Seal'];
const isLimitedStarter = (item: Item) => item.starter === true && !STARTER_RULE_EXEMPT.some((n) => n.toLowerCase() === item.name.toLowerCase());

const identity = (item: Item) => item.transformsFrom ?? item.id;

/**
 * Why `candidate` cannot go into `slot`, or null when the pick is allowed. Every other slot is considered (the slot's own
 * current item is ignored, so it can be replaced). Checked in order: already owned, second pair of boots, penetration
 * group, exclusive passive, support item (by roleLock 'support', not the GoldPer tag: Stormsurge has it), starter item (the
 * `starter` flag, except the names in `STARTER_RULE_EXEMPT`, which are ignored as candidate and as held item). The elixir slot is never passed in.
 */
export function pickBlockReason(candidate: Item, slots: ReadonlyArray<Item | null>, slot: number): string | null {
  const others = slots.filter((o, i): o is Item => i !== slot && o !== null);
  const dup = others.find((o) => identity(o) === identity(candidate));
  if (dup) return `Already in your build (${dup.name})`;
  if (candidate.tags.includes('Boots')) {
    const boots = others.find((o) => o.tags.includes('Boots'));
    if (boots) return `Only one pair of boots per build (you have ${boots.name})`;
  }
  const mine = penGroups(candidate);
  for (const other of others) {
    const shared = penGroups(other).find((g) => mine.includes(g));
    if (shared) return `Only one ${shared} penetration item per build (you have ${other.name})`;
  }
  const names = exclusivePassives(candidate).map((n) => n.toLowerCase());
  for (const other of others) {
    const shared = exclusivePassives(other).find((n) => names.includes(n.toLowerCase()));
    if (shared) return `Only one ${shared} item per build (you have ${other.name})`;
  }
  if (candidate.roleLock === 'support') {
    const held = others.find((o) => o.roleLock === 'support');
    if (held) return `Only one support item per build (you have ${held.name})`;
  }
  if (isLimitedStarter(candidate)) {
    const held = others.find(isLimitedStarter);
    if (held) return `Only one starter item per build (you have ${held.name})`;
  }
  return null;
}
