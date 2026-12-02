import type { Item, Role, StatBlock } from '../types';
import { MAX_LEVEL } from './champion';
import { emptyStats } from './stats';

export type { Role };

/** Roles in UI order. */
export const ROLES: ReadonlyArray<{ id: Role; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'top', label: 'Top' },
  { id: 'jungle', label: 'Jungle' },
  { id: 'mid', label: 'Mid' },
  { id: 'bot', label: 'Bot' },
  { id: 'support', label: 'Support' },
];

export function roleLabel(role: Role): string {
  return ROLES.find((r) => r.id === role)?.label ?? role;
}

/**
 * Role quest numbers that Data Dragon does not contain (it only says "increased level cap"
 * / "bonus move speed"). Source: League of Legends wiki, role quests, patch 16.23.
 */
export const TOP_QUEST_MAX_LEVEL = 20;
export const JUNGLE_MS_PERCENT = 0.04;
export const JUNGLE_MS_PERCENT_OUT_OF_COMBAT = 0.08;

/** Level cap of the role; the Top cap of 20 needs the completed quest (`questCompleted`, default true). */
export function maxLevelForRole(role: Role, questCompleted = true): number {
  return role === 'top' && questCompleted ? TOP_QUEST_MAX_LEVEL : MAX_LEVEL;
}

/**
 * Items that are the reward of a quest: tier 3 boots (Mid) and the support upgrades built from Bounty of Worlds.
 * Derived from the item graph flags: Mid items, and Support items that are not role triggers (World Atlas is the trigger and stays free).
 * Jungle pets are not rewards (you start with them).
 */
export function isQuestRewardItem(item: Pick<Item, 'roleLock' | 'roleTrigger'>): boolean {
  return item.roleLock === 'mid' || (item.roleLock === 'support' && item.roleTrigger !== true);
}

/** Items without a role lock are usable by everyone; locked items only by their own role (and quest rewards only with the completed quest). */
export function canUseItem(item: Pick<Item, 'roleLock' | 'roleTrigger'>, role: Role, questCompleted = true): boolean {
  if (item.roleLock && item.roleLock !== role) return false;
  return questCompleted || !isQuestRewardItem(item);
}

/** May the item be picked in the item picker under this role? Trigger items are also pickable with role None. */
export function canPickItem(item: Pick<Item, 'roleLock' | 'roleTrigger'>, role: Role, questCompleted = true): boolean {
  return canUseItem(item, role, questCompleted) || (role === 'none' && item.roleTrigger === true);
}

/** Why a quest reward item cannot be picked while the quest is not completed, else null. */
export function questBlockReason(item: Pick<Item, 'roleLock' | 'roleTrigger'>, role: Role, questCompleted: boolean): string | null {
  if (questCompleted || role === 'none' || item.roleLock !== role || !isQuestRewardItem(item)) return null;
  return `Requires the ${roleLabel(role)} quest to be completed`;
}

/** Bot has an extra (7th) boots slot, but only with the completed quest. */
export function hasBotBootsSlot(role: Role, questCompleted = true): boolean {
  return role === 'bot' && questCompleted;
}

/** The role after picking an item: a trigger item switches role None to its roleLock. */
export function roleAfterPick(item: Pick<Item, 'roleLock' | 'roleTrigger'>, role: Role): Role {
  return role === 'none' && item.roleTrigger === true && item.roleLock ? item.roleLock : role;
}

/**
 * Puts `item` into slot `index`. If the pick changes the role (trigger item with role None),
 * the usual role-change rearranging is applied; the picked item is valid for the new role,
 * so it is kept, while items of other roles are cleared.
 */
export function pickItem(
  slots: ReadonlyArray<Item | null>,
  index: number,
  item: Item,
  role: Role,
  mainSlots = 6,
): { slots: (Item | null)[]; role: Role } {
  const placed = slots.map((x, j) => (j === index ? item : x));
  const next = roleAfterPick(item, role);
  if (next === role) return { slots: placed, role };
  return { slots: rearrangeSlotsForRole(placed, role, next, mainSlots), role: next };
}

/** Parses "+8% bonus Attack Damage and Ability Power" -> 0.08. Null if not found. */
export function parseMidBonusPercent(text: string): number | null {
  const m = /\+?\s*(\d+(?:\.\d+)?)\s*%\s*bonus\s+Attack\s+Damage\s+and\s+Ability\s+Power/i.exec(text);
  if (!m) return null;
  const v = parseFloat(m[1]);
  return Number.isFinite(v) ? v / 100 : null;
}

export interface RoleStatsInput {
  /** Bonus AD from items + runes + stacks. */
  bonusAd: number;
  totalAp: number;
  inJungle: boolean;
  outOfCombat: boolean;
}

/** Stats granted by the completed role quest (zeros where the role gives no stats). */
export function roleStats(role: Role, midBonusPercent: number | null, input: RoleStatsInput, questCompleted = true): StatBlock {
  const s = emptyStats();
  if (!questCompleted) return s;
  if (role === 'mid' && midBonusPercent !== null && midBonusPercent > 0) {
    s.attackDamage = midBonusPercent * Math.max(0, input.bonusAd);
    s.abilityPower = midBonusPercent * Math.max(0, input.totalAp);
  } else if (role === 'jungle' && input.inJungle) {
    s.moveSpeedPercent = input.outOfCombat ? JUNGLE_MS_PERCENT_OUT_OF_COMBAT : JUNGLE_MS_PERCENT;
  }
  return s;
}

/**
 * Slots after a role change: items the new role cannot use are cleared. Slots 0-5 are the
 * main slots, slot 6 is the Bot boots slot. Switching to Bot moves the first boots item of
 * the main slots into the (empty) boots slot and clears any other boots there; leaving Bot
 * clears the boots slot. Without the completed quest nothing is unlocked: reward items are cleared and Bot has no boots slot.
 */
export function rearrangeSlotsForRole(
  slots: ReadonlyArray<Item | null>,
  _fromRole: Role,
  toRole: Role,
  mainSlots = 6,
  questCompleted = true,
): (Item | null)[] {
  const out = slots.map((x) => (x && canUseItem(x, toRole, questCompleted) ? x : null));
  if (!hasBotBootsSlot(toRole, questCompleted)) return out.map((x, i) => (i < mainSlots ? x : null));
  const isBoots = (i: Item | null) => !!i && i.tags.includes('Boots');
  let boots = out[mainSlots] ?? null;
  for (let i = 0; i < mainSlots; i++) {
    if (!isBoots(out[i])) continue;
    if (!boots) boots = out[i];
    out[i] = null;
  }
  out[mainSlots] = boots;
  return out;
}
