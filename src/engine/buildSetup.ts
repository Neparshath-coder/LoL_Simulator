/**
 * A build setup: everything the user configures for one champion in the build calculator (yours or an enemy's).
 * Pure state transitions and the computation helpers live here; the React page only holds the state. See features/enemies.md.
 */
import type { Ability, Champion, Item, Role, RuneTree, StatBlock } from '../types';
import { abilityBuffContribution, applyAbilityBuffs, type BuildWithAbilityBuffs } from './abilityBuffs';
import { defaultRanks, toTargetInputs, type RankedSlot } from './abilityView';
import { calculateBuild, type BuildResult } from './build';
import { emptyItemEffectInputs, isMelee, type ItemEffectInputs } from './itemEffects';
import type { OnHitSideInputs } from './matchup';
import { phantomHitActive } from './onHit';
import { pickBlockReason } from './itemRules';
import { hasBotBootsSlot, maxLevelForRole, pickItem, questBlockReason, rearrangeSlotsForRole } from './roles';
import { emptyRunePage, type RunePage, type ShardValues } from './runes';
import { emptyStackInputs, type StackInputs } from './stacks';
import { STAT_KEYS, emptyStats } from './stats';

export const MAIN_SLOTS = 6;
/** Bot role: index of the extra boots slot. */
export const BOOTS_SLOT = 6;
/** Picker target for the separate elixir slot (not an index into `slots`). */
export const ELIXIR_SLOT = 7;
export const MAX_ENEMIES = 5;

export interface AbilityTargetState {
  armor: number;
  magicResist: number;
  maxHp: number;
  /** Percent 0..100 (the engine takes a fraction). */
  currentHpPercent: number;
  stacks: number;
}

export const DEFAULT_TARGET: AbilityTargetState = { armor: 80, magicResist: 50, maxHp: 2500, currentHpPercent: 100, stacks: 1 };

/** `targetSource` value for the manual target inputs; any other value is the `id` of the setup that is the target. */
export const CUSTOM_TARGET = 'custom';
/** Id of your own setup. */
export const YOU_ID = 'you';

export interface BuildSetup {
  /** `YOU_ID` for your build, `enemy-N` for enemies: stable while other enemies are added or removed. */
  id: string;
  champId: string | null;
  level: number;
  role: Role;
  /** Role quest completed (default true); without it the role reward is not unlocked, see roles.ts. Irrelevant for role None. */
  roleQuestCompleted: boolean;
  inJungle: boolean;
  /** Length 7: 6 main slots + the Bot boots slot. */
  slots: (Item | null)[];
  elixir: Item | null;
  runePage: RunePage;
  stackInputs: StackInputs;
  itemEffectInputs: ItemEffectInputs;
  abilityRanks: Record<RankedSlot, number>;
  /** Checked ability self-buffs (`buffKey`). */
  checkedBuffs: ReadonlySet<string>;
  /** Manual ability target (also holds the current HP % and stacks used with a selected setup). */
  target: AbilityTargetState;
  /** `CUSTOM_TARGET` or the id of the setup whose combat stats are the ability target. */
  targetSource: string;
}

export function emptyBuildSetup(id: string = YOU_ID, level = 11): BuildSetup {
  return {
    id,
    champId: null,
    level,
    role: 'none',
    roleQuestCompleted: true,
    inJungle: false,
    slots: Array<Item | null>(MAIN_SLOTS + 1).fill(null),
    elixir: null,
    runePage: emptyRunePage(),
    stackInputs: emptyStackInputs(),
    itemEffectInputs: emptyItemEffectInputs(),
    abilityRanks: defaultRanks(level),
    checkedBuffs: new Set(),
    target: { ...DEFAULT_TARGET },
    targetSource: CUSTOM_TARGET,
  };
}

/** Items that count for the stats: the visible slots (the boots slot only for Bot) plus the elixir. */
export function setupItems(setup: BuildSetup): Item[] {
  const visible = hasBotBootsSlot(setup.role, setup.roleQuestCompleted) ? setup.slots : setup.slots.slice(0, MAIN_SLOTS);
  return [...visible.filter((s): s is Item => s !== null), ...(setup.elixir ? [setup.elixir] : [])];
}

export function calculateSetup(setup: BuildSetup, champion: Champion, runeTrees: ReadonlyArray<RuneTree>, midBonusPercent: number | null, shardValues?: ShardValues): BuildResult {
  return calculateBuild(
    champion, setup.level, setupItems(setup), setup.runePage,
    { inputs: setup.stackInputs, runeTrees },
    { role: setup.role, midBonusPercent, inJungle: setup.inJungle, questCompleted: setup.roleQuestCompleted },
    setup.itemEffectInputs,
    shardValues,
    toTargetInputs(setup.target),
  );
}

/**
 * Stats of the checked ability self-buffs (all zero without abilities / checked buffs). Computed from the build's own stats,
 * with the manual target only: it never depends on another setup, so setups cannot depend on each other in a cycle.
 */
export function setupBuffContribution(setup: BuildSetup, result: BuildResult, abilities: ReadonlyArray<Ability> | null): StatBlock {
  if (!abilities || setup.checkedBuffs.size === 0) return emptyStats();
  const t = setup.target;
  return abilityBuffContribution(
    abilities, setup.abilityRanks,
    {
      base: result.base, total: result.total, level: result.level, attackSpeed: result.attackSpeed, stacks: t.stacks,
      target: { armor: t.armor, magicResist: t.magicResist, maxHp: t.maxHp, currentHpPercent: Math.min(1, Math.max(0, t.currentHpPercent / 100)) },
    },
    setup.checkedBuffs,
  );
}

/** Items, melee flag and Phantom Hit state for the on-hit damage of a matchup side. */
export function setupOnHitInputs(setup: BuildSetup, champion: Champion): OnHitSideInputs {
  const items = setupItems(setup);
  return { items, melee: isMelee(champion), phantomHit: phantomHitActive(items, setup.itemEffectInputs) };
}

/** The build with the ability buffs, or null when the buffs add nothing. */
export function withAbilityBuffs(result: BuildResult, contribution: StatBlock): BuildWithAbilityBuffs | null {
  return STAT_KEYS.some((k) => contribution[k] !== 0) ? applyAbilityBuffs(result, contribution) : null;
}

// ---------------------------------------------------------------------------
// State transitions
// ---------------------------------------------------------------------------

/** Role change: items the new role cannot use are cleared, the level is clamped to the role's cap. A new role starts with the quest completed. */
export function changeRole(setup: BuildSetup, next: Role): BuildSetup {
  return {
    ...setup,
    role: next,
    roleQuestCompleted: true,
    level: Math.min(setup.level, maxLevelForRole(next)),
    slots: rearrangeSlotsForRole(setup.slots, setup.role, next, MAIN_SLOTS),
  };
}

/**
 * Ticks / unticks "Quest completed". Unticking clears the reward items and the Bot boots slot and clamps the level
 * (same rearranging as a role change); ticking again does not bring them back.
 */
export function setRoleQuestCompleted(setup: BuildSetup, completed: boolean): BuildSetup {
  if (completed === setup.roleQuestCompleted) return setup;
  return {
    ...setup,
    roleQuestCompleted: completed,
    level: Math.min(setup.level, maxLevelForRole(setup.role, completed)),
    slots: rearrangeSlotsForRole(setup.slots, setup.role, setup.role, MAIN_SLOTS, completed),
  };
}

/** Picks an item into a slot (or the elixir slot). A role trigger item with role None also switches the role. */
export function pickSetupItem(setup: BuildSetup, slot: number, item: Item): BuildSetup {
  if (slot === ELIXIR_SLOT) return { ...setup, elixir: item };
  if (pickBlockReason(item, setup.slots, slot) || questBlockReason(item, setup.role, setup.roleQuestCompleted)) return setup;
  const r = pickItem(setup.slots, slot, item, setup.role, MAIN_SLOTS);
  return {
    ...setup,
    slots: r.slots,
    role: r.role,
    roleQuestCompleted: r.role !== setup.role ? true : setup.roleQuestCompleted,
    level: r.role !== setup.role ? Math.min(setup.level, maxLevelForRole(r.role)) : setup.level,
  };
}

export function clearSetupSlot(setup: BuildSetup, slot: number): BuildSetup {
  if (slot === ELIXIR_SLOT) return { ...setup, elixir: null };
  return { ...setup, slots: setup.slots.map((x, j) => (j === slot ? null : x)) };
}

/** Picks the champion; a different champion resets the ability ranks and the checked buffs. */
export function pickSetupChampion(setup: BuildSetup, champId: string): BuildSetup {
  if (champId === setup.champId) return setup;
  return { ...setup, champId, abilityRanks: defaultRanks(setup.level), checkedBuffs: new Set() };
}

export function toggleSetupBuff(setup: BuildSetup, key: string, on: boolean): BuildSetup {
  const checked = new Set(setup.checkedBuffs);
  if (on) checked.add(key); else checked.delete(key);
  return { ...setup, checkedBuffs: checked };
}

/** Next free enemy id (`enemy-N`, N one above the highest in use). */
export function nextEnemyId(enemies: ReadonlyArray<BuildSetup>): string {
  const used = enemies.map((e) => Number(e.id.replace('enemy-', ''))).filter((n) => Number.isFinite(n));
  return `enemy-${Math.max(0, ...used) + 1}`;
}

/** Appends a new empty enemy; unchanged at the maximum. */
export function addEnemy(enemies: ReadonlyArray<BuildSetup>): BuildSetup[] {
  if (enemies.length >= MAX_ENEMIES) return [...enemies];
  return [...enemies, emptyBuildSetup(nextEnemyId(enemies))];
}

/** Removes an enemy; every setup that had it as ability target falls back to the custom target. */
export function removeEnemy(you: BuildSetup, enemies: ReadonlyArray<BuildSetup>, id: string): { you: BuildSetup; enemies: BuildSetup[] } {
  const fix = (s: BuildSetup): BuildSetup => (s.targetSource === id ? { ...s, targetSource: CUSTOM_TARGET } : s);
  return { you: fix(you), enemies: enemies.filter((e) => e.id !== id).map(fix) };
}

/**
 * The ability target of a setup: with a selected setup (whose combat stats are given) armor / MR / max HP come from it,
 * otherwise the manual inputs. Current HP % and stacks always come from the setup.
 */
export function resolveTarget(setup: BuildSetup, selected: { total: StatBlock } | null): AbilityTargetState {
  if (setup.targetSource === CUSTOM_TARGET || !selected) return setup.target;
  return { ...setup.target, armor: selected.total.armor, magicResist: selected.total.magicResist, maxHp: selected.total.hp };
}
