import type { Rune, RuneTree, StatBlock } from '../types';
import { MAX_LEVEL, MIN_LEVEL } from './champion';
import { adaptiveAdFromAp, findRune, plainText, type RunePage } from './runes';
import { STAT_KEYS, emptyStats } from './stats';

/**
 * Numeric effects of simple stat runes. Every number is parsed from the Data Dragon rune `longDesc`;
 * a parser returns null when the text does not match (the effect then adds 0). See features/runes.md.
 */

const text = (html: string): string => plainText(html);
const n = (s: string): number => Number(s);
/** Percent text -> fraction without float noise (3.5 -> 0.035). */
const frac = (s: string): number => Math.round(Number(s) * 1e4) / 1e6;
const f1 = (v: number): string => (Math.round(v * 10) / 10).toString();

// ---------------------------------------------------------------------------
// Parsers
// ---------------------------------------------------------------------------

export interface TranscendenceRow { level: number; abilityHaste: number }
/** "Level 5: +5 Ability Haste Level 8: +5 Ability Haste Level 11: ..." -> rows with ability haste only. */
export function parseTranscendence(html: string): TranscendenceRow[] | null {
  const rows: TranscendenceRow[] = [];
  const re = /Level\s+(\d+)\s*:\s*\+\s*([\d.]+)\s*Ability Haste/gi;
  const t = text(html);
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) rows.push({ level: n(m[1]), abilityHaste: n(m[2]) });
  return rows.length > 0 ? rows : null;
}

export interface CelerityData { moreEffective: number; moveSpeedPercent: number }
export function parseCelerity(html: string): CelerityData | null {
  const t = text(html);
  const e = /([\d.]+)%\s+more effective/i.exec(t);
  const ms = /gain\s+([\d.]+)%\s+Move Speed/i.exec(t);
  if (!e || !ms) return null;
  return { moreEffective: frac(e[1]), moveSpeedPercent: frac(ms[1]) };
}

export interface JackData { hastePerStack: number; adaptiveLow: number; adaptiveHigh: number; lowAt: number; highAt: number }
export function parseJackOfAllTrades(html: string): JackData | null {
  const t = text(html);
  const h = /Each stack grants you\s+([\d.]+)\s+Ability Haste/i.exec(t);
  const a = /Gain\s+([\d.]+)\s+or\s+([\d.]+)\s+bonus Adaptive Force at\s+(\d+)\s+and\s+(\d+)\s+stacks/i.exec(t);
  if (!h || !a) return null;
  return { hastePerStack: n(h[1]), adaptiveLow: n(a[1]), adaptiveHigh: n(a[2]), lowAt: n(a[3]), highAt: n(a[4]) };
}

export interface AbsoluteFocusData { adMax: number; apMax: number; adLevel1: number; apLevel1: number; /** Health threshold in percent (70), null when the text has none. */ healthThresholdPercent: number | null }
export function parseAbsoluteFocus(html: string): AbsoluteFocusData | null {
  const t = text(html);
  const up = /bonus of up to\s+([\d.]+)\s+Attack Damage or\s+([\d.]+)\s+Ability Power/i.exec(t);
  const l1 = /Grants\s+([\d.]+)\s+Attack Damage or\s+([\d.]+)\s+Ability Power at level 1/i.exec(t);
  if (!up || !l1) return null;
  const th = /While above\s+([\d.]+)%\s+health/i.exec(t);
  return { adMax: n(up[1]), apMax: n(up[2]), adLevel1: n(l1[1]), apLevel1: n(l1[2]), healthThresholdPercent: th ? n(th[1]) : null };
}

export interface ConditioningData { minutes: number; armor: number; magicResist: number; percent: number }
export function parseConditioning(html: string): ConditioningData | null {
  const m = /After\s+(\d+)\s+min gain\s+\+([\d.]+)\s+Armor and\s+\+([\d.]+)\s+Magic Resist and increase your Armor and Magic Resist by\s+([\d.]+)%/i.exec(text(html));
  return m ? { minutes: n(m[1]), armor: n(m[2]), magicResist: n(m[3]), percent: frac(m[4]) } : null;
}

export interface WaterwalkingData { moveSpeed: number; apMin: number; apMax: number }
export function parseWaterwalking(html: string): WaterwalkingData | null {
  const m = /Gain\s+([\d.]+)\s+Move Speed and\s+([\d.]+)\s*-\s*([\d.]+)\s+Adaptive Force/i.exec(text(html));
  return m ? { moveSpeed: n(m[1]), apMin: n(m[2]), apMax: n(m[3]) } : null;
}

export interface UnflinchingData { resist: number }
export function parseUnflinching(html: string): UnflinchingData | null {
  const m = /Gain\s+([\d.]+)\s+Armor and Magic Resist when crowd controlled/i.exec(text(html));
  return m ? { resist: n(m[1]) } : null;
}

export interface OvergrowthData { healthPerStep: number; step: number; threshold: number; healthPercent: number }
export function parseOvergrowth(html: string): OvergrowthData | null {
  const t = text(html);
  const a = /permanently gaining\s+([\d.]+)\s+maximum health for every\s+(\d+)/i.exec(t);
  const b = /absorbed\s+(\d+)\s+monsters or enemy minions,\s*gain an additional\s+([\d.]+)%\s+maximum health/i.exec(t);
  if (!a || !b || n(a[2]) <= 0) return null;
  return { healthPerStep: n(a[1]), step: n(a[2]), threshold: n(b[1]), healthPercent: frac(b[2]) };
}

export interface ManaflowData { manaPerStack: number; maxMana: number; maxStacks: number }
export function parseManaflowBand(html: string): ManaflowData | null {
  const m = /permanently increases your maximum mana by\s+([\d.]+),\s*up to\s+([\d.]+)\s+mana/i.exec(text(html));
  if (!m || n(m[1]) <= 0) return null;
  return { manaPerStack: n(m[1]), maxMana: n(m[2]), maxStacks: Math.floor(n(m[2]) / n(m[1])) };
}

export interface BiscuitData { intervalMinutes: number; untilMinutes: number; health: number }
export function parseBiscuitDelivery(html: string): BiscuitData | null {
  const t = text(html);
  const a = /every\s+(\d+)\s+mins?,\s*until\s+(\d+)\s+min/i.exec(t);
  const h = /permanently increases your max health by\s+([\d.]+)/i.exec(t);
  if (!a || !h || n(a[1]) <= 0) return null;
  return { intervalMinutes: n(a[1]), untilMinutes: n(a[2]), health: n(h[1]) };
}

// ---------------------------------------------------------------------------
// Unconditional runes ("From runes")
// ---------------------------------------------------------------------------

export interface RuneEffectNote {
  name: string;
  summary: string;
  approx: boolean;
}

export interface PermanentRuneResult {
  stats: StatBlock;
  /** Celerity: all bonus move speed (flat and percent) is multiplied by 1 + this. 0 without Celerity. */
  moveSpeedBonusEffectiveness: number;
  /** Jack of All Trades stack count, null without the rune (or unreadable text). */
  jackStacks: number | null;
  notes: RuneEffectNote[];
}

/** Distinct stats (non-zero keys, gold per 10 excluded) of the summed item stats: approximation of Jack's "different stats". */
export function distinctItemStats(itemStats: StatBlock): number {
  return STAT_KEYS.filter((k) => k !== 'goldPer10' && itemStats[k] !== 0).length;
}

function chosen(page: RunePage, trees: ReadonlyArray<RuneTree>): Rune[] {
  const out: Rune[] = [];
  for (const id of [page.keystoneId, ...page.primaryRuneIds, ...page.secondaryRuneIds]) {
    const r = findRune(trees, id);
    if (r && !out.includes(r)) out.push(r);
  }
  return out;
}

/** Transcendence, Celerity and Jack of All Trades: stats that need no input (only the level and the items). */
export function permanentRuneStats(
  page: RunePage,
  trees: ReadonlyArray<RuneTree>,
  level: number,
  itemStats: StatBlock,
  adaptive: 'ad' | 'ap',
): PermanentRuneResult {
  const stats = emptyStats();
  const notes: RuneEffectNote[] = [];
  let moveSpeedBonusEffectiveness = 0;
  let jackStacks: number | null = null;
  for (const rune of chosen(page, trees)) {
    switch (rune.key) {
      case 'Transcendence': {
        const rows = parseTranscendence(rune.longDesc);
        if (!rows) break;
        const ah = rows.filter((r) => level >= r.level).reduce((s, r) => s + r.abilityHaste, 0);
        stats.abilityHaste += ah;
        notes.push({ name: rune.name, summary: `+${f1(ah)} ability haste at level ${level}`, approx: false });
        break;
      }
      case 'Celerity': {
        const d = parseCelerity(rune.longDesc);
        if (!d) break;
        stats.moveSpeedPercent += d.moveSpeedPercent;
        moveSpeedBonusEffectiveness += d.moreEffective;
        notes.push({ name: rune.name, summary: `+${f1(d.moveSpeedPercent * 100)}% move speed, bonus move speed ${f1(d.moreEffective * 100)}% more effective`, approx: false });
        break;
      }
      case 'JackOfAllTrades': {
        const d = parseJackOfAllTrades(rune.longDesc);
        if (!d) break;
        const stacks = distinctItemStats(itemStats);
        jackStacks = stacks;
        const ap = stacks >= d.highAt ? d.adaptiveHigh : stacks >= d.lowAt ? d.adaptiveLow : 0;
        stats.abilityHaste += d.hastePerStack * stacks;
        let summary = `${stacks} stacks: +${f1(d.hastePerStack * stacks)} ability haste`;
        if (ap > 0) {
          if (adaptive === 'ap') { stats.abilityPower += ap; summary += `, +${f1(ap)} AP`; }
          else { const ad = adaptiveAdFromAp(ap); stats.attackDamage += ad; summary += `, +${f1(ad)} AD`; }
        }
        notes.push({ name: rune.name, summary: `${summary} (stat count from items is approximate)`, approx: true });
        break;
      }
      default: break;
    }
  }
  return { stats, moveSpeedBonusEffectiveness, jackStacks, notes };
}

/** Linear interpolation by level (1..18, levels above 18 use the level 18 value). */
export function adaptiveByLevel(min: number, max: number, level: number): number {
  const l = Math.min(Math.max(level, MIN_LEVEL), MAX_LEVEL);
  return min + ((max - min) * (l - MIN_LEVEL)) / (MAX_LEVEL - MIN_LEVEL);
}
