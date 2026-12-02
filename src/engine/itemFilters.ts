/**
 * Item shop filtering: stat groups and tiers. Pure, framework-free, no Data Dragon access.
 * See features/item-shop.md.
 */
import type { Item, StatKey } from '../types';
import type { StatColorKind } from './runeText';
import { fuzzyScore } from './fuzzySearch';
import { itemSearchAliases } from './itemAliases';
import { plainText } from './runes';

// ---------------------------------------------------------------------------
// Stat groups
// ---------------------------------------------------------------------------

export interface StatGroup {
  id: string;
  label: string;
  /** Community Dragon stat icon file name (without .png), see statIconUrl. */
  icon: string;
  /** StatBlock keys; a non-zero value matches the item's stats. */
  statKeys: StatKey[];
  /** Data Dragon tags; having one matches the item's stats. */
  tags: string[];
  /** Whole-word passive text keywords (case-insensitive; keywords of 2 letters or less are case-sensitive). */
  keywords: string[];
  /** Phrases removed from the text before keyword matching (e.g. "armor penetration" is not Armor). */
  excludePhrases: string[];
  /** Colour kind for the UI label. */
  color: StatColorKind | null;
}

function group(
  id: string,
  label: string,
  icon: string,
  color: StatColorKind | null,
  statKeys: StatKey[],
  tags: string[],
  keywords: string[],
  excludePhrases: string[] = [],
): StatGroup {
  return { id, label, icon, color, statKeys, tags, keywords, excludePhrases };
}

export const STAT_GROUPS: StatGroup[] = [
  group('ad', 'Attack damage', 'scalead','ad', ['attackDamage'], ['Damage'], ['attack damage', 'AD']),
  group('crit', 'Critical strike', 'scalecrit','crit', ['critChance', 'critDamage'], ['CriticalStrike'], ['critical strike', 'crit']),
  group('as', 'Attack speed', 'scaleas','as', ['bonusAttackSpeed'], ['AttackSpeed'], ['attack speed']),
  group('onhit', 'On-hit', 'onhit',null, [], ['OnHit'], ['on-hit']),
  group('armorpen', 'Armor penetration', 'scaleapen','ad', ['lethality', 'armorPenPercent'], ['ArmorPenetration'], ['lethality', 'armor penetration']),
  group('ap', 'Ability power', 'scaleap','ap', ['abilityPower'], ['SpellDamage'], ['ability power', 'AP']),
  group('mana', 'Mana & regen', 'scalemana','mana', ['mana', 'manaRegen', 'baseManaRegenPercent'], ['Mana', 'ManaRegen'], ['mana']),
  group('magicpen', 'Magic penetration', 'scalempen','ap', ['magicPenFlat', 'magicPenPercent'], ['MagicPenetration'], ['magic penetration']),
  group('health', 'Health & regen', 'scalehealth','health', ['hp', 'hpRegen', 'baseHpRegenPercent'], ['Health', 'HealthRegen'], ['health']),
  group('armor', 'Armor', 'scalearmor','armor', ['armor'], ['Armor'], ['armor'], ['armor penetration']),
  group('mr', 'Magic resist', 'scalemr','mr', ['magicResist'], ['SpellBlock'], ['magic resist'], ['magic penetration']),
  group('haste', 'Ability haste', 'scaleah','haste', ['abilityHaste', 'basicAbilityHaste', 'ultimateAbilityHaste'], ['AbilityHaste', 'CooldownReduction'], ['ability haste']),
  group('ms', 'Move speed', 'scalems','ms', ['moveSpeed', 'moveSpeedPercent'], ['Boots', 'NonbootsMovement'], ['move speed', 'movement speed']),
  group('vamp', 'Life steal & vamp', 'scalels','heal', ['lifeSteal', 'omnivamp'], ['LifeSteal', 'SpellVamp'], ['life steal', 'omnivamp', 'physical vamp']),
  group('healshield', 'Heal & shield power', 'scalehealshield','heal', ['healShieldPower'], [], ['heal and shield power']),
  group('tenacity', 'Tenacity', 'scaletenacity','status', ['tenacity'], ['Tenacity'], ['tenacity']),
];

export type FilterScope = 'both' | 'stats' | 'passives';

export interface GroupMatch {
  stats: boolean;
  passive: boolean;
  /** The sentence of the passive text that matched (only when passive is true). */
  snippet?: string;
}

// ---------------------------------------------------------------------------
// Passive text
// ---------------------------------------------------------------------------

/** Item description without the <stats>…</stats> block, as plain text. */
export function passiveText(item: Pick<Item, 'description'>): string {
  return plainText(item.description.replace(/<stats>[\s\S]*?<\/stats>/gi, ' '));
}

const RATIO_STAT =
  '(?:attack damage|ability power|attack speed|armor|magic resist(?:ance)?|health|mana|move(?:ment)? speed|AD|AP)';
const RATIO_RE = new RegExp(
  `\\b(?:equal to|plus)\\s+\\d+(?:\\.\\d+)?\\s*%\\s+(?:of\\s+)?(?:(?:your|the target's|target's)\\s+)?(?:(?:bonus|maximum|max|missing|current|base|total)\\s+)*${RATIO_STAT}\\b`,
  'gi',
);

/** Removes ratio expressions: parenthesised text and "equal to / plus N% … <stat>" phrases. */
export function stripRatios(text: string): string {
  let out = text;
  // Innermost parentheses first so nested ones are removed too.
  let prev: string;
  do {
    prev = out;
    out = out.replace(/\([^()]*\)/g, ' ');
  } while (out !== prev);
  out = out.replace(RATIO_RE, ' ');
  return out.replace(/\s+/g, ' ').replace(/ ([.,;!?])/g, '$1').trim();
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).filter((s) => s.length > 0);
}

/** "target's", "their" … (plus optional "missing"/"max" words): a stat named after these belongs to the enemy. */
const ENEMY_PREFIX_RE =
  /(?<![\w-])(?:the target['’]s|target['’]s|enemy['’]s|enemies['’]|their)\s+(?:(?:missing|maximum|max|bonus|current)\s+)*/gi;
const ENEMY_MARK = '§ ';

const ENEMY_STAT =
  "(?:attack damage|ability power|attack speed|armor|magic resist(?:ance)?|health|mana|move(?:ment)? speed|AD|AP)";
/** "the target's Armor and Magic Resist": the whole stat list belongs to the enemy. */
const ENEMY_CHAIN_RE = new RegExp(
  `(?<![\\w-])(?:the target['’]s|target['’]s|enemy['’]s|enemies['’]|their)\\s+(?:(?:missing|maximum|max|bonus|current)\\s+)*${ENEMY_STAT}(?:(?:\\s*,\\s*(?:(?:and|or)\\s+)?|\\s+(?:and|or)\\s+)${ENEMY_STAT})*(?![\\w-])`,
  'gi',
);

/** Returns the first sentence (exactly as in the text) containing a keyword, after ignoring ratios, enemy stats and excluded phrases. */
function keywordSentence(text: string, keywords: string[], excludePhrases: string[]): string | undefined {
  if (text === '') return undefined;
  const excludes = excludePhrases.map((p) => new RegExp(`(?<![\\w-])${escapeRe(p)}(?![\\w-])`, 'gi'));
  const res = keywords.map((k) => {
    const flags = k.length <= 2 ? '' : 'i';
    return new RegExp(`(?<![\\w-])(?<!${ENEMY_MARK})${escapeRe(k)}(?![\\w-])`, flags);
  });
  for (const sentence of splitSentences(text)) {
    let s = stripRatios(sentence).replace(ENEMY_CHAIN_RE, ' ').replace(ENEMY_PREFIX_RE, ENEMY_MARK);
    for (const ex of excludes) s = s.replace(ex, ' ');
    if (res.some((re) => re.test(s))) return sentence;
  }
  return undefined;
}

function passiveMatch(text: string, g: StatGroup): string | undefined {
  return keywordSentence(text, g.keywords, g.excludePhrases);
}

export function matchStatGroup(item: Item, g: StatGroup): GroupMatch {
  const stats = g.statKeys.some((k) => item.stats[k] !== 0) || g.tags.some((t) => item.tags.includes(t));
  const snippet = passiveMatch(passiveText(item), g);
  return snippet === undefined ? { stats, passive: false } : { stats, passive: true, snippet };
}

export interface SelectionMatch {
  ok: boolean;
  /** True when at least one selected group matched through the passive but not through the item's stats. */
  passiveOnly: boolean;
  /** Matching passive sentences of the selected groups (deduplicated). */
  snippets: string[];
}

/** Does the item satisfy every selected group under the given scope? */
export function matchSelection(item: Item, groups: StatGroup[], scope: FilterScope): SelectionMatch {
  let passiveOnly = false;
  const snippets: string[] = [];
  for (const g of groups) {
    const m = matchStatGroup(item, g);
    const viaStats = scope !== 'passives' && m.stats;
    const viaPassive = scope !== 'stats' && m.passive;
    if (!viaStats && !viaPassive) return { ok: false, passiveOnly: false, snippets: [] };
    if (viaPassive && !m.stats) passiveOnly = true;
    if (viaPassive && m.snippet && !snippets.includes(m.snippet)) snippets.push(m.snippet);
  }
  return { ok: true, passiveOnly, snippets };
}

// ---------------------------------------------------------------------------
// Tiers
// ---------------------------------------------------------------------------

export type ItemTier = 'starter' | 'boots' | 'basic' | 'epic' | 'legendary' | 'other';

/** Display order of the grid sections. */
export const TIER_ORDER: ItemTier[] = ['starter', 'boots', 'basic', 'epic', 'legendary', 'other'];

export const TIER_LABELS: Record<ItemTier, string> = {
  starter: 'Starter',
  boots: 'Boots',
  basic: 'Basic',
  epic: 'Epic',
  legendary: 'Legendary',
  other: 'Consumables',
};

/** Consumable items (potions, wards, elixirs): not offered in the normal build slots. */
export function isConsumable(item: Pick<Item, 'tags'>): boolean {
  return item.tags.includes('Consumable');
}

/** Elixirs: consumables whose name starts with "Elixir". */
export function isElixir(item: Pick<Item, 'tags' | 'name'>): boolean {
  return isConsumable(item) && item.name.startsWith('Elixir');
}

export function itemTier(item: Item): ItemTier {
  if (item.tags.includes('Consumable') || item.tags.includes('Trinket')) return 'other';
  if (item.tags.includes('Boots')) return 'boots';
  if (item.transformsFrom) return 'legendary';
  const noFrom = item.from.length === 0;
  const noInto = item.into.length === 0;
  if (noFrom && noInto && (item.tags.includes('Lane') || item.tags.includes('Jungle'))) return 'starter';
  if (noFrom) return 'basic';
  if (!noInto) return 'epic';
  return 'legendary';
}

/** Sort by cost, then name. Returns a new array. */
export function sortItems(items: Item[]): Item[] {
  return [...items].sort((a, b) => a.gold.total - b.gold.total || a.name.localeCompare(b.name));
}

export interface TierSection {
  tier: ItemTier;
  label: string;
  items: Item[];
}

/** Groups items into non-empty tier sections in display order, each sorted. */
export function groupByTier(items: Item[]): TierSection[] {
  return TIER_ORDER
    .map((tier) => ({
      tier,
      label: TIER_LABELS[tier],
      items: sortItems(items.filter((i) => itemTier(i) === tier)),
    }))
    .filter((s) => s.items.length > 0);
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------

export interface ItemFilter {
  query: string;
  groupIds: string[];
  scope: FilterScope;
}

export function filterItems(items: Item[], f: ItemFilter): Item[] {
  const groups = STAT_GROUPS.filter((g) => f.groupIds.includes(g.id));
  return items.filter((i) => {
    const { aliases, strong } = itemSearchAliases(i);
    return fuzzyScore(f.query, i.name, aliases, strong) !== null && matchSelection(i, groups, f.scope).ok;
  });
}

/** The highest-scoring item for the query (ties: first in the given order); undefined when none matches. */
export function bestMatch(items: Item[], query: string): Item | undefined {
  let best: Item | undefined;
  let bestScore = -Infinity;
  for (const i of items) {
    const { aliases, strong } = itemSearchAliases(i);
    const s = fuzzyScore(query, i.name, aliases, strong);
    if (s !== null && s > bestScore) { best = i; bestScore = s; }
  }
  return best;
}
