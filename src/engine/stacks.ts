import type { Champion, Item, Rune, RuneTree, StatBlock } from '../types';
import { MAX_LEVEL, MIN_LEVEL, clampLevel } from './champion';
import { ADAPTIVE_AD_PER_AP, adaptiveAdFromAp, findRune, plainText, type RunePage } from './runes';
import { emptyStats } from './stats';
import {
  adaptiveByLevel, parseAbsoluteFocus, parseBiscuitDelivery, parseConditioning, parseManaflowBand, parseOvergrowth, parseUnflinching, parseWaterwalking,
} from './runeEffects';

/**
 * Stacks: stacking runes and kill-based stacks (runes, items, champion passives).
 * See features/stacks.md. Numbers are read from the Data Dragon text where possible;
 * only the constants below (documented exceptions) are hard-coded.
 */

export interface StackInputs {
  kills: number;
  assists: number;
  outOfCombat: boolean;
  /** Game time in minutes (0..MAX_GAME_MINUTES), for time-based runes. */
  minutes: number;
  /** Rune id -> current stacks (own slider per rune). */
  runeStacks: Record<number, number>;
  /** Absolute Focus: standing above its health threshold (default true). */
  aboveHealthThreshold: boolean;
  /** Waterwalking: standing in the river. */
  inRiver: boolean;
  /** Unflinching: crowd controlled. */
  crowdControlled: boolean;
  /** Overgrowth: monsters and minions absorbed (integer, 0..MAX_ABSORBED). */
  minionsAbsorbed: number;
  /** Champion deaths, integer 0..MAX_KDA_COUNT (Glory loss). */
  deaths: number;
  /** Hubris: the 90 s buff is active (a takedown in the last 90 s). Default true. */
  hubrisBuffActive: boolean;
  /** Veigar: enemy champions hit by abilities (integer, 0..MAX_ABSORBED). */
  veigarSpellHits: number;
  /** Bel'Veth: epic monsters killed (integer, 0..MAX_KDA_COUNT). */
  epicMonsters: number;
  /** Bel'Veth, Sion: large monsters / large minions killed (integer, 0..MAX_ABSORBED). */
  largeUnits: number;
  /** Sion: other minions / monsters killed (integer, 0..MAX_OTHER_UNITS). */
  otherUnitsKilled: number;
}

export function emptyStackInputs(): StackInputs {
  return { kills: 0, assists: 0, outOfCombat: false, minutes: 0, runeStacks: {}, aboveHealthThreshold: true, inRiver: false, crowdControlled: false, minionsAbsorbed: 0,
    deaths: 0, hubrisBuffActive: true, veigarSpellHits: 0, epicMonsters: 0, largeUnits: 0, otherUnitsKilled: 0 };
}

/** Kills and assists are capped so uncapped effects cannot reach Infinity. */
export const MAX_KDA_COUNT = 999;
export const MAX_GAME_MINUTES = 90;
export const MAX_ABSORBED = 9999;
export const MAX_OTHER_UNITS = 99999;
const count = (n: number, max = Number.MAX_SAFE_INTEGER): number => (Number.isFinite(n) && n > 0 ? Math.min(max, Math.floor(n)) : 0);

/** Negative / NaN -> 0, fractions floored. Rune stacks are only floored here (each effect applies its own max). */
export function sanitizeStackInputs(inputs: StackInputs): StackInputs {
  const runeStacks: Record<number, number> = {};
  for (const [id, v] of Object.entries(inputs.runeStacks)) runeStacks[Number(id)] = count(v);
  return { kills: count(inputs.kills, MAX_KDA_COUNT), assists: count(inputs.assists, MAX_KDA_COUNT), outOfCombat: !!inputs.outOfCombat, minutes: count(inputs.minutes, MAX_GAME_MINUTES), runeStacks,
    aboveHealthThreshold: inputs.aboveHealthThreshold !== false, inRiver: !!inputs.inRiver, crowdControlled: !!inputs.crowdControlled,
    minionsAbsorbed: count(inputs.minionsAbsorbed, MAX_ABSORBED),
    deaths: count(inputs.deaths, MAX_KDA_COUNT), hubrisBuffActive: inputs.hubrisBuffActive !== false,
    veigarSpellHits: count(inputs.veigarSpellHits, MAX_ABSORBED), epicMonsters: count(inputs.epicMonsters, MAX_KDA_COUNT),
    largeUnits: count(inputs.largeUnits, MAX_ABSORBED), otherUnitsKilled: count(inputs.otherUnitsKilled, MAX_OTHER_UNITS) };
}

export function takedowns(inputs: StackInputs): number {
  const s = sanitizeStackInputs(inputs);
  return s.kills + s.assists;
}

/** Best case: every takedown is a different enemy champion, max 5. */
export function uniqueTakedowns(inputs: StackInputs): number {
  return Math.min(5, takedowns(inputs));
}

// ---------------------------------------------------------------------------
// Constants (not in Data Dragon)
// ---------------------------------------------------------------------------

/** Glory gained per kill / assist (wiki). */
export const DARK_SEAL_GLORY = { kill: 2, assist: 1 };
/**
 * Bel'Veth attack speed per stack (fraction) at a level, from the constants above (2% at level 18).
 * Levels above 18 use the level 18 value (project convention for levels 19-20).
 */
export function belvethAttackSpeedPerStack(level: number): number {
  const c = CHAMPION_STACK_EFFECTS.Belveth;
  const l = Math.min(Math.max(Math.floor(level), MIN_LEVEL), MAX_LEVEL); // capped at 18
  let v = c.attackSpeedPerStackLevel1;
  for (let lv = 2; lv <= l; lv++) {
    let gain = 0;
    for (const b of c.attackSpeedGainPerLevel) if (lv >= b.fromLevel) gain = b.gain;
    v += gain;
  }
  return Math.round(v * 1e6) / 1e6;
}

export const MEJAI_GLORY = { kill: 4, assist: 2 };
/** Hubris (Data Dragon text has empty number placeholders): base AD and AD per stack. */
export const HUBRIS = { melee: { base: 15, perStack: 3 }, ranged: { base: 10, perStack: 2 } };
/** Adaptive AD per AP: the shared ratio constant of the shards (defined in runes.ts). */
export { ADAPTIVE_AD_PER_AP };
/** Champions with base attack range at or below this count as melee (approximation). */
export const MELEE_MAX_RANGE = 250;

export const ITEM_ID = { darkSeal: '1082', mejai: '3041', greaves: '3008', immortalPath: '3168', hubris: '6697' } as const;

/**
 * Kill-based champion passives. Data Dragon has no numbers for champion passives, so these
 * come from the League wiki (November 2026, live patch 16.23). Update on patch changes.
 * Approximations: Rengar's trophy steps ((n+1)% squared; the wiki only gives "1% - 36%", the Community Dragon
 * bin has no per-trophy table), Swain's fragments per takedown.
 * Verified against the Community Dragon 16.23 champion bins: Bel'Veth (BelvethPassive: ASPerStackLevel1Value 0.1,
 * ASPerStackInitialBonusPerLevel 0.05, +0.10 per level from level 6, +0.15 per level from level 11 = 2% at level 18) and
 * Sion (SionW data values HPPerKill 4, HPPerChampKill 15, HPPerLargeKill 15).
 */
export const CHAMPION_STACK_EFFECTS = {
  Rengar: { maxTrophies: 5 },
  Veigar: { apPerStack: 1, stacksPerTakedown: 5 },
  /** Stacks per takedown / epic monster / large unit. Attack speed per stack (fraction): level 1 value, then gain per level from the given level on. */
  Belveth: {
    stacksPerTakedown: 2, stacksPerEpic: 2, stacksPerLarge: 1,
    attackSpeedPerStackLevel1: 0.001,
    attackSpeedGainPerLevel: [{ fromLevel: 2, gain: 0.0005 }, { fromLevel: 6, gain: 0.001 }, { fromLevel: 11, gain: 0.0015 }],
  },
  /** Max health per champion takedown or large unit, and per other minion / monster. */
  Sion: { healthPerTakedownOrLarge: 15, healthPerOther: 4 },
  Swain: { healthPerFragment: 15, fragmentsPerTakedown: 1 },
} as const;

// ---------------------------------------------------------------------------
// Text parsers (all return null when the text does not match)
// ---------------------------------------------------------------------------

const num = (s: string): number => Number(s);
/** Percent text -> fraction, rounded to avoid float noise (0.45 -> 0.0045). */
const frac = (s: string): number => Math.round(Number(s) * 1e4) / 1e6;
const text = (html: string): string => plainText(html);

export interface ConquerorData { apMin: number; apMax: number; maxStacks: number }
export function parseConqueror(html: string): ConquerorData | null {
  const t = text(html);
  const g = /gaining\s+([\d.]+)\s*-\s*([\d.]+)\s+Adaptive Force per stack/i.exec(t);
  const m = /Stacks up to\s+(\d+)/i.exec(t);
  if (!g || !m) return null;
  return { apMin: num(g[1]), apMax: num(g[2]), maxStacks: num(m[1]) };
}

export interface LethalTempoData { melee: number; ranged: number; maxStacks: number }
export function parseLethalTempo(html: string): LethalTempoData | null {
  const t = text(html);
  const m = /\[\s*([\d.]+)%\s*Melee\s*\|\|\s*([\d.]+)%\s*Ranged\s*\]\s*Attack Speed.*?up to\s+(\d+)/i.exec(t);
  if (!m) return null;
  return { melee: frac(m[1]), ranged: frac(m[2]), maxStacks: num(m[3]) };
}

export interface LegendAlacrityData { base: number; perStack: number; maxStacks: number }
export function parseLegendAlacrity(html: string): LegendAlacrityData | null {
  const m = /Gain\s+([\d.]+)%\s+attack speed plus an additional\s+([\d.]+)%\s+for every Legend stack\s*\(\s*max\s+(\d+)\s+stacks\s*\)/i.exec(text(html));
  if (!m) return null;
  return { base: frac(m[1]), perStack: frac(m[2]), maxStacks: num(m[3]) };
}

export interface LegendHasteData { perStack: number; maxStacks: number }
export function parseLegendHaste(html: string): LegendHasteData | null {
  const m = /Gain\s+([\d.]+)\s+basic ability haste for every Legend stack\s*\(\s*max\s+(\d+)\s+stacks\s*\)/i.exec(text(html));
  if (!m) return null;
  return { perStack: num(m[1]), maxStacks: num(m[2]) };
}

export interface LegendBloodlineData { lifeStealPerStack: number; maxStacks: number; healthAtMax: number }
export function parseLegendBloodline(html: string): LegendBloodlineData | null {
  const t = text(html);
  const m = /Gain\s+([\d.]+)%\s+Life Steal for every Legend stack\s*\(\s*max\s+(\d+)\s+stacks\s*\)/i.exec(t);
  const h = /gain\s+([\d.]+)\s+max health/i.exec(t);
  if (!m || !h) return null;
  return { lifeStealPerStack: frac(m[1]), maxStacks: num(m[2]), healthAtMax: num(h[1]) };
}

export interface RelentlessHunterData { moveSpeedPerStack: number }
export function parseRelentlessHunter(html: string): RelentlessHunterData | null {
  const m = /Gain\s+([\d.]+)\s+Move Speed out of combat per Bounty Hunter stack/i.exec(text(html));
  return m ? { moveSpeedPerStack: num(m[1]) } : null;
}

export interface UltimateHunterData { base: number; perStack: number }
export function parseUltimateHunter(html: string): UltimateHunterData | null {
  const m = /gains\s+([\d.]+)\s+Ability Haste,\s*plus an additional\s+([\d.]+)\s+Ability Haste per Bounty Hunter stack/i.exec(text(html));
  return m ? { base: num(m[1]), perStack: num(m[2]) } : null;
}

export interface GrislyMementosData { maxStacks: number; hastePerStack: number }
export function parseGrislyMementos(html: string): GrislyMementosData | null {
  const t = text(html);
  const max = /up to\s+(\d+)\s+total/i.exec(t);
  const haste = /Gain\s+([\d.]+)\s+Trinket Haste for each collected/i.exec(t);
  if (!max || !haste) return null;
  return { maxStacks: num(max[1]), hastePerStack: num(haste[1]) };
}

export interface GatheringStormRow { minutes: number; ap: number; ad: number }
export function parseGatheringStorm(html: string): GatheringStormRow[] | null {
  const rows: GatheringStormRow[] = [];
  const re = /(\d+)\s*min\s*:\s*\+\s*([\d.]+)\s*AP\s*or\s*([\d.]+)\s*AD/gi;
  let m: RegExpExecArray | null;
  const t = text(html);
  while ((m = re.exec(t))) rows.push({ minutes: num(m[1]), ap: num(m[2]), ad: num(m[3]) });
  if (rows.length === 0) return null;
  return rows.sort((a, b) => a.minutes - b.minutes);
}

export interface GloryData { apPerGlory: number; maxGlory: number; moveSpeedPercent: number; moveSpeedAtGlory: number; /** Glory lost per death (0 when the text has none). */ lossPerDeath: number }
/** Dark Seal and Mejai's. Move speed part is optional (0 when absent). */
export function parseGlory(html: string): GloryData | null {
  const t = text(html);
  const ap = /Gain\s+([\d.]+)\s+Ability Power per Glory/i.exec(t);
  const max = /Glory,?\s+up to\s+(\d+)/i.exec(t);
  if (!ap || !max) return null;
  const loss = /(\d+)\s+Glory is lost on death/i.exec(t);
  const ms = /([\d.]+)%\s+Move Speed at\s+(\d+)\s+or higher Glory/i.exec(t);
  return {
    apPerGlory: num(ap[1]),
    maxGlory: num(max[1]),
    moveSpeedPercent: ms ? frac(ms[1]) : 0,
    moveSpeedAtGlory: ms ? num(ms[2]) : 0,
    lossPerDeath: loss ? num(loss[1]) : 0,
  };
}

export interface OmnivampStackData { perStack: number; maxStacks: number }
export function parseOmnivampStacks(html: string): OmnivampStackData | null {
  const m = /Gain\s+([\d.]+)%\s+Omnivamp on Champion takedown,\s*stacking up to\s+(\d+)\s+times/i.exec(text(html));
  return m ? { perStack: frac(m[1]), maxStacks: num(m[2]) } : null;
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

export interface StackEffectLine {
  source: 'rune' | 'item' | 'champion';
  name: string;
  stacks: number;
  maxStacks: number | null;
  /** Plain text, e.g. "+24.0 AP (8 Glory)". */
  summary: string;
  modelled: boolean;
  /** True when the value rests on an approximation (shown as "(approx.)"). */
  approx: boolean;
  /** On/off effect (condition input): the panel shows active / inactive instead of a stack count. */
  toggle?: boolean;
}

export interface StackResult {
  stats: StatBlock;
  effects: StackEffectLine[];
  /** Fraction of bonus AD to add (Rengar). Applied by calculateBuild. */
  bonusAdPercent: number;
  /** Fractions of the TOTAL armor, magic resist and max health to add last (Conditioning, Overgrowth). Applied by calculateBuild. */
  armorPercent: number;
  magicResistPercent: number;
  healthPercent: number;
}

/** Max stacks of a slider rune, or null if the key has no slider or the text cannot be read. */
function sliderMax(rune: Rune): number | null {
  switch (rune.key) {
    case 'Conqueror': return parseConqueror(rune.longDesc)?.maxStacks ?? null;
    case 'LethalTempo': return parseLethalTempo(rune.longDesc)?.maxStacks ?? null;
    case 'LegendAlacrity': return parseLegendAlacrity(rune.longDesc)?.maxStacks ?? null;
    case 'LegendBloodline': return parseLegendBloodline(rune.longDesc)?.maxStacks ?? null;
    case 'LegendHaste': return parseLegendHaste(rune.longDesc)?.maxStacks ?? null;
    case 'ManaflowBand': return parseManaflowBand(rune.longDesc)?.maxStacks ?? null;
    default: return null;
  }
}

function chosenRunes(page: RunePage, trees: ReadonlyArray<RuneTree>): Rune[] {
  const ids = [page.keystoneId, ...page.primaryRuneIds, ...page.secondaryRuneIds];
  const out: Rune[] = [];
  for (const id of ids) {
    const r = findRune(trees, id);
    if (r && !out.includes(r)) out.push(r);
  }
  return out;
}

/** Chosen runes that get a stack slider (text must be readable). */
export function stackableRunes(page: RunePage, trees: ReadonlyArray<RuneTree>): { rune: Rune; max: number }[] {
  const out: { rune: Rune; max: number }[] = [];
  for (const rune of chosenRunes(page, trees)) {
    const max = sliderMax(rune);
    if (max !== null) out.push({ rune, max });
  }
  return out;
}

/** Which condition inputs the chosen runes use (the panel shows only those). */
export interface ConditionInputsNeeded {
  /** Absolute Focus health threshold in percent, null when unreadable or the rune is not chosen. */
  healthThresholdPercent: number | null;
  aboveHealthThreshold: boolean; inRiver: boolean; crowdControlled: boolean; minionsAbsorbed: boolean }
export function conditionInputsNeeded(page: RunePage, trees: ReadonlyArray<RuneTree>): ConditionInputsNeeded {
  const runes = chosenRunes(page, trees);
  const keys = new Set(runes.map((r) => r.key));
  const focus = runes.find((r) => r.key === 'AbsoluteFocus');
  return {
    healthThresholdPercent: focus ? parseAbsoluteFocus(focus.longDesc)?.healthThresholdPercent ?? null : null,
    aboveHealthThreshold: keys.has('AbsoluteFocus'),
    inRiver: keys.has('Waterwalking'),
    crowdControlled: keys.has('Unflinching'),
    minionsAbsorbed: keys.has('Overgrowth'),
  };
}

/** Which build-dependent inputs the panel shows: Hubris in the build, or the selected champion's own inputs. */
export interface BuildInputsNeeded { hubris: boolean; veigar: boolean; belveth: boolean; sion: boolean; largeUnits: boolean }
export function buildInputsNeeded(champion: Champion | undefined, items: ReadonlyArray<Item>): BuildInputsNeeded {
  const belveth = champion?.id === 'Belveth';
  const sion = champion?.id === 'Sion';
  return {
    hubris: items.some((i) => i.id === ITEM_ID.hubris),
    veigar: champion?.id === 'Veigar',
    belveth,
    sion,
    largeUnits: belveth || sion,
  };
}

const clampInt = (v: number, max: number): number => Math.max(0, Math.min(max, Math.floor(v)));
const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();
const pct = (fraction: number): string => `${Math.round(fraction * 1e4) / 100}%`;

export function stackStats(
  champion: Champion,
  level: number,
  items: ReadonlyArray<Item>,
  runePage: RunePage,
  runeTrees: ReadonlyArray<RuneTree>,
  inputs: StackInputs,
  adaptive: 'ad' | 'ap',
): StackResult {
  const inp = sanitizeStackInputs(inputs);
  const stats = emptyStats();
  const effects: StackEffectLine[] = [];
  const kills = inp.kills;
  const assists = inp.assists;
  const td = kills + assists;
  const utd = Math.min(5, td);
  const melee = champion.stats.base.attackRange <= MELEE_MAX_RANGE;
  let bonusAdPercent = 0;
  let armorPercent = 0;
  let magicResistPercent = 0;
  let healthPercent = 0;
  const lvl = Math.min(Math.max(level, MIN_LEVEL), MAX_LEVEL);

  const notModelled = (source: StackEffectLine['source'], name: string): void => {
    effects.push({ source, name, stacks: 0, maxStacks: null, summary: 'not modelled (text could not be read)', modelled: false, approx: false });
  };

  // --- runes ---
  for (const rune of chosenRunes(runePage, runeTrees)) {
    const name = rune.name;
    const sliderStacks = (max: number) => clampInt(inp.runeStacks[rune.id] ?? 0, max);
    switch (rune.key) {
      case 'Conqueror': {
        const d = parseConqueror(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const n = sliderStacks(d.maxStacks);
        const perStackAp = d.apMin + ((d.apMax - d.apMin) * (clampLevel(level) - 1)) / (MAX_LEVEL - 1);
        const ap = perStackAp * n;
        let summary: string;
        if (adaptive === 'ap') { stats.abilityPower += ap; summary = `+${f1(ap)} AP`; }
        else { const ad = ap * ADAPTIVE_AD_PER_AP; stats.attackDamage += ad; summary = `+${f1(ad)} AD`; }
        effects.push({ source: 'rune', name, stacks: n, maxStacks: d.maxStacks, summary: `${summary} (${f1(perStackAp)} AP per stack at level ${clampLevel(level)}, adaptive)`, modelled: true, approx: true });
        break;
      }
      case 'LethalTempo': {
        const d = parseLethalTempo(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const n = sliderStacks(d.maxStacks);
        const per = melee ? d.melee : d.ranged;
        stats.bonusAttackSpeed += per * n;
        effects.push({ source: 'rune', name, stacks: n, maxStacks: d.maxStacks, summary: `+${pct(per * n)} attack speed (${melee ? 'melee' : 'ranged'}, ${pct(per)} per stack)`, modelled: true, approx: false });
        break;
      }
      case 'LegendAlacrity': {
        const d = parseLegendAlacrity(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const n = sliderStacks(d.maxStacks);
        const as = d.base + d.perStack * n;
        stats.bonusAttackSpeed += as;
        effects.push({ source: 'rune', name, stacks: n, maxStacks: d.maxStacks, summary: `+${pct(as)} attack speed`, modelled: true, approx: false });
        break;
      }
      case 'LegendBloodline': {
        const d = parseLegendBloodline(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const n = sliderStacks(d.maxStacks);
        const ls = d.lifeStealPerStack * n;
        stats.lifeSteal += ls;
        let summary = `+${pct(ls)} life steal`;
        if (n >= d.maxStacks) { stats.hp += d.healthAtMax; summary += `, +${f1(d.healthAtMax)} health`; }
        effects.push({ source: 'rune', name, stacks: n, maxStacks: d.maxStacks, summary, modelled: true, approx: false });
        break;
      }
      case 'LegendHaste': {
        const d = parseLegendHaste(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const n = sliderStacks(d.maxStacks);
        stats.basicAbilityHaste += d.perStack * n;
        effects.push({ source: 'rune', name, stacks: n, maxStacks: d.maxStacks, summary: `+${f1(d.perStack * n)} basic ability haste`, modelled: true, approx: false });
        break;
      }
      case 'RelentlessHunter': {
        const d = parseRelentlessHunter(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const ms = inp.outOfCombat ? d.moveSpeedPerStack * utd : 0;
        stats.moveSpeed += ms;
        effects.push({
          source: 'rune', name, stacks: utd, maxStacks: 5,
          summary: inp.outOfCombat ? `+${f1(ms)} move speed (out of combat)` : `+0 move speed (only out of combat: ${f1(d.moveSpeedPerStack * utd)} possible)`,
          modelled: true, approx: true,
        });
        break;
      }
      case 'UltimateHunter': {
        const d = parseUltimateHunter(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const ah = d.base + d.perStack * utd;
        stats.ultimateAbilityHaste += ah;
        effects.push({ source: 'rune', name, stacks: utd, maxStacks: 5, summary: `+${f1(ah)} ultimate ability haste`, modelled: true, approx: true });
        break;
      }
      case 'GrislyMementos': {
        const d = parseGrislyMementos(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const n = Math.min(d.maxStacks, td);
        effects.push({ source: 'rune', name, stacks: n, maxStacks: d.maxStacks, summary: `+${f1(d.hastePerStack * n)} trinket haste (not a stat in the table)`, modelled: false, approx: false });
        break;
      }
      case 'GatheringStorm': {
        const rows = parseGatheringStorm(rune.longDesc);
        if (!rows) { notModelled('rune', name); break; }
        const k = Math.floor(inp.minutes / 10);
        let ap = 0;
        let ad = 0;
        let approx = false;
        if (k > 0) {
          const row = rows.find((r) => r.minutes === k * 10);
          if (row) { ap = row.ap; ad = row.ad; }
          else {
            approx = true;
            ap = rows[0].ap * (k * (k + 1)) / 2;
            ad = ap * ADAPTIVE_AD_PER_AP;
          }
        }
        let summary: string;
        if (adaptive === 'ap') { stats.abilityPower += ap; summary = `+${f1(ap)} AP`; }
        else { stats.attackDamage += ad; summary = `+${f1(ad)} AD`; }
        effects.push({ source: 'rune', name, stacks: k, maxStacks: null, summary: `${summary} (${k * 10} min)`, modelled: true, approx });
        break;
      }
      case 'AbsoluteFocus': {
        const d = parseAbsoluteFocus(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const active = inp.aboveHealthThreshold;
        const ad = adaptiveByLevel(d.adLevel1, d.adMax, lvl);
        const ap = adaptiveByLevel(d.apLevel1, d.apMax, lvl);
        let summary: string;
        if (!active) summary = '+0 (below the health threshold)';
        else if (adaptive === 'ap') { stats.abilityPower += ap; summary = `+${f1(ap)} AP at level ${lvl} (adaptive)`; }
        else { stats.attackDamage += ad; summary = `+${f1(ad)} AD at level ${lvl} (adaptive)`; }
        effects.push({ source: 'rune', name, stacks: active ? 1 : 0, maxStacks: null, toggle: true, summary, modelled: true, approx: true });
        break;
      }
      case 'Conditioning': {
        const d = parseConditioning(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const active = inp.minutes >= d.minutes;
        if (active) {
          stats.armor += d.armor;
          stats.magicResist += d.magicResist;
          armorPercent += d.percent;
          magicResistPercent += d.percent;
        }
        effects.push({
          source: 'rune', name, stacks: active ? 1 : 0, maxStacks: null, toggle: true,
          summary: active ? `+${f1(d.armor)} armor, +${f1(d.magicResist)} magic resist, +${pct(d.percent)} total armor and magic resist` : `+0 (active from ${d.minutes} min)`,
          modelled: true, approx: false,
        });
        break;
      }
      case 'Waterwalking': {
        const d = parseWaterwalking(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const active = inp.inRiver;
        const ap = adaptiveByLevel(d.apMin, d.apMax, lvl);
        let summary: string;
        if (!active) summary = '+0 (only in the river)';
        else {
          stats.moveSpeed += d.moveSpeed;
          if (adaptive === 'ap') { stats.abilityPower += ap; summary = `+${f1(d.moveSpeed)} move speed, +${f1(ap)} AP at level ${lvl} (adaptive)`; }
          else { const ad = adaptiveAdFromAp(ap); stats.attackDamage += ad; summary = `+${f1(d.moveSpeed)} move speed, +${f1(ad)} AD at level ${lvl} (adaptive)`; }
        }
        effects.push({ source: 'rune', name, stacks: active ? 1 : 0, maxStacks: null, toggle: true, summary, modelled: true, approx: true });
        break;
      }
      case 'Unflinching': {
        const d = parseUnflinching(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const active = inp.crowdControlled;
        if (active) { stats.armor += d.resist; stats.magicResist += d.resist; }
        effects.push({
          source: 'rune', name, stacks: active ? 1 : 0, maxStacks: null, toggle: true,
          summary: active ? `+${f1(d.resist)} armor and magic resist (crowd controlled)` : '+0 (only when crowd controlled)',
          modelled: true, approx: false,
        });
        break;
      }
      case 'Overgrowth': {
        const d = parseOvergrowth(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const absorbed = inp.minionsAbsorbed;
        const hp = d.healthPerStep * Math.floor(absorbed / d.step);
        stats.hp += hp;
        let summary = `+${f1(hp)} health`;
        if (absorbed >= d.threshold) { healthPercent += d.healthPercent; summary += `, +${pct(d.healthPercent)} max health`; }
        effects.push({ source: 'rune', name, stacks: absorbed, maxStacks: null, summary, modelled: true, approx: false });
        break;
      }
      case 'ManaflowBand': {
        const d = parseManaflowBand(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const k = sliderStacks(d.maxStacks);
        stats.mana += d.manaPerStack * k;
        effects.push({ source: 'rune', name, stacks: k, maxStacks: d.maxStacks, summary: `+${f1(d.manaPerStack * k)} max mana`, modelled: true, approx: false });
        break;
      }
      case 'BiscuitDelivery': {
        const d = parseBiscuitDelivery(rune.longDesc);
        if (!d) { notModelled('rune', name); break; }
        const biscuits = Math.floor(Math.min(inp.minutes, d.untilMinutes) / d.intervalMinutes);
        stats.hp += d.health * biscuits;
        effects.push({
          source: 'rune', name, stacks: biscuits, maxStacks: Math.floor(d.untilMinutes / d.intervalMinutes),
          summary: `+${f1(d.health * biscuits)} max health (assumes every biscuit is consumed)`, modelled: true, approx: true,
        });
        break;
      }
      default: break;
    }
  }

  // --- items (each item id counts once) ---
  const byId = new Map<string, Item>();
  for (const it of items) if (!byId.has(it.id)) byId.set(it.id, it);
  const mejai = byId.get(ITEM_ID.mejai);
  const darkSeal = mejai ? undefined : byId.get(ITEM_ID.darkSeal);

  const gloryItem = (item: Item, perKill: { kill: number; assist: number }) => {
    const d = parseGlory(item.description);
    if (!d) { notModelled('item', item.name); return; }
    const gained = Math.min(d.maxGlory, perKill.kill * kills + perKill.assist * assists);
    // Order of events is unknown: assume every death comes after the takedowns.
    const glory = Math.max(0, gained - d.lossPerDeath * inp.deaths);
    const lossApplies = inp.deaths > 0 && d.lossPerDeath > 0;
    const ap = d.apPerGlory * glory;
    stats.abilityPower += ap;
    let summary = `+${f1(ap)} AP (${glory} Glory${lossApplies ? `, ${gained} gained - ${d.lossPerDeath} per death` : ''})`;
    if (lossApplies) summary += ' (assumes deaths after the takedowns)';
    if (d.moveSpeedPercent > 0 && glory >= d.moveSpeedAtGlory) {
      stats.moveSpeedPercent += d.moveSpeedPercent;
      summary += `, +${pct(d.moveSpeedPercent)} move speed`;
    }
    effects.push({ source: 'item', name: item.name, stacks: glory, maxStacks: d.maxGlory, summary, modelled: true, approx: lossApplies });
  };
  if (mejai) gloryItem(mejai, MEJAI_GLORY);
  if (darkSeal) gloryItem(darkSeal, DARK_SEAL_GLORY);

  for (const id of [ITEM_ID.greaves, ITEM_ID.immortalPath]) {
    const item = byId.get(id);
    if (!item) continue;
    const d = parseOmnivampStacks(item.description);
    if (!d) { notModelled('item', item.name); continue; }
    const n = Math.min(d.maxStacks, td);
    stats.omnivamp += d.perStack * n;
    effects.push({ source: 'item', name: item.name, stacks: n, maxStacks: d.maxStacks, summary: `+${pct(d.perStack * n)} omnivamp`, modelled: true, approx: false });
  }

  const hubris = byId.get(ITEM_ID.hubris);
  if (hubris) {
    const c = melee ? HUBRIS.melee : HUBRIS.ranged;
    const ad = td >= 1 && inp.hubrisBuffActive ? c.base + c.perStack * td : 0;
    stats.attackDamage += ad;
    effects.push({
      source: 'item', name: hubris.name, stacks: td, maxStacks: null,
      summary: inp.hubrisBuffActive ? `+${f1(ad)} AD (90 s buff active)` : '+0 AD (90 s buff inactive, the permanent stacks are kept)',
      modelled: true, approx: true,
    });
  }

  // --- champion passives ---
  switch (champion.id) {
    case 'Rengar': {
      bonusAdPercent = (utd + 1) ** 2 / 100;
      effects.push({ source: 'champion', name: 'Rengar (Trophies)', stacks: utd, maxStacks: CHAMPION_STACK_EFFECTS.Rengar.maxTrophies, summary: `+${pct(bonusAdPercent)} bonus AD`, modelled: true, approx: true });
      break;
    }
    case 'Veigar': {
      const c = CHAMPION_STACK_EFFECTS.Veigar;
      const n = inp.veigarSpellHits + c.stacksPerTakedown * td;
      stats.abilityPower += c.apPerStack * n;
      effects.push({ source: 'champion', name: 'Veigar (Phenomenal Evil Power)', stacks: n, maxStacks: null, summary: `+${f1(c.apPerStack * n)} AP`, modelled: true, approx: false });
      break;
    }
    case 'Belveth': {
      const c = CHAMPION_STACK_EFFECTS.Belveth;
      const n = c.stacksPerTakedown * td + c.stacksPerEpic * inp.epicMonsters + c.stacksPerLarge * inp.largeUnits;
      const per = belvethAttackSpeedPerStack(level);
      stats.bonusAttackSpeed += per * n;
      effects.push({ source: 'champion', name: "Bel'Veth (Death in Lavender)", stacks: n, maxStacks: null, summary: `+${pct(per * n)} attack speed (${pct(per)} per stack)`, modelled: true, approx: false });
      break;
    }
    case 'Sion': {
      const c = CHAMPION_STACK_EFFECTS.Sion;
      const hp = c.healthPerTakedownOrLarge * (td + inp.largeUnits) + c.healthPerOther * inp.otherUnitsKilled;
      stats.hp += hp;
      effects.push({ source: 'champion', name: 'Sion (Soul Furnace)', stacks: td + inp.largeUnits + inp.otherUnitsKilled, maxStacks: null, summary: `+${f1(hp)} max health`, modelled: true, approx: false });
      break;
    }
    case 'Swain': {
      const c = CHAMPION_STACK_EFFECTS.Swain;
      const n = c.fragmentsPerTakedown * td;
      stats.hp += c.healthPerFragment * n;
      effects.push({ source: 'champion', name: 'Swain (Soul Fragments)', stacks: n, maxStacks: null, summary: `+${f1(c.healthPerFragment * n)} health`, modelled: true, approx: true });
      break;
    }
    default: break;
  }

  return { stats, effects, bonusAdPercent, armorPercent, magicResistPercent, healthPercent };
}
