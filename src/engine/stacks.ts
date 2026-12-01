import type { Champion, Item, Rune, RuneTree, StatBlock } from '../types';
import { MAX_LEVEL, MIN_LEVEL, clampLevel } from './champion';
import { ADAPTIVE_AD, ADAPTIVE_AP, findRune, plainText, type RunePage } from './runes';
import { emptyStats } from './stats';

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
}

export function emptyStackInputs(): StackInputs {
  return { kills: 0, assists: 0, outOfCombat: false, minutes: 0, runeStacks: {} };
}

/** Kills and assists are capped so uncapped effects cannot reach Infinity. */
export const MAX_KDA_COUNT = 999;
export const MAX_GAME_MINUTES = 90;
const count = (n: number, max = Number.MAX_SAFE_INTEGER): number => (Number.isFinite(n) && n > 0 ? Math.min(max, Math.floor(n)) : 0);

/** Negative / NaN -> 0, fractions floored. Rune stacks are only floored here (each effect applies its own max). */
export function sanitizeStackInputs(inputs: StackInputs): StackInputs {
  const runeStacks: Record<number, number> = {};
  for (const [id, v] of Object.entries(inputs.runeStacks)) runeStacks[Number(id)] = count(v);
  return { kills: count(inputs.kills, MAX_KDA_COUNT), assists: count(inputs.assists, MAX_KDA_COUNT), outOfCombat: !!inputs.outOfCombat, minutes: count(inputs.minutes, MAX_GAME_MINUTES), runeStacks };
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
export const MEJAI_GLORY = { kill: 4, assist: 2 };
/** Hubris (Data Dragon text has empty number placeholders): base AD and AD per stack. */
export const HUBRIS = { melee: { base: 15, perStack: 3 }, ranged: { base: 10, perStack: 2 } };
/** Adaptive AD per AP, same ratio as the shards (5.4 / 9). */
export const ADAPTIVE_AD_PER_AP = ADAPTIVE_AD / ADAPTIVE_AP;
/** Champions with base attack range at or below this count as melee (approximation). */
export const MELEE_MAX_RANGE = 250;

export const ITEM_ID = { darkSeal: '1082', mejai: '3041', greaves: '3008', immortalPath: '3168', hubris: '6697' } as const;

/**
 * Kill-based champion passives. Data Dragon has no numbers for champion passives, so these
 * come from the League wiki (November 2026, live patch 16.23). Update on patch changes.
 * Approximations: Rengar's trophy steps ((n+1)% squared; the wiki only gives "1% - 36%"),
 * Bel'Veth's linear 0.1% -> 2% attack speed per stack by level, Swain's fragments per takedown.
 */
export const CHAMPION_STACK_EFFECTS = {
  Rengar: { maxTrophies: 5 },
  Veigar: { apPerStack: 1, stacksPerTakedown: 5 },
  Belveth: { stacksPerTakedown: 2, attackSpeedPerStackMin: 0.001, attackSpeedPerStackMax: 0.02 },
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

export interface GloryData { apPerGlory: number; maxGlory: number; moveSpeedPercent: number; moveSpeedAtGlory: number }
/** Dark Seal and Mejai's. Move speed part is optional (0 when absent). */
export function parseGlory(html: string): GloryData | null {
  const t = text(html);
  const ap = /Gain\s+([\d.]+)\s+Ability Power per Glory/i.exec(t);
  const max = /Glory,?\s+up to\s+(\d+)/i.exec(t);
  if (!ap || !max) return null;
  const ms = /([\d.]+)%\s+Move Speed at\s+(\d+)\s+or higher Glory/i.exec(t);
  return {
    apPerGlory: num(ap[1]),
    maxGlory: num(max[1]),
    moveSpeedPercent: ms ? frac(ms[1]) : 0,
    moveSpeedAtGlory: ms ? num(ms[2]) : 0,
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
}

export interface StackResult {
  stats: StatBlock;
  effects: StackEffectLine[];
  /** Fraction of bonus AD to add (Rengar). Applied by calculateBuild. */
  bonusAdPercent: number;
}

/** Max stacks of a slider rune, or null if the key has no slider or the text cannot be read. */
function sliderMax(rune: Rune): number | null {
  switch (rune.key) {
    case 'Conqueror': return parseConqueror(rune.longDesc)?.maxStacks ?? null;
    case 'LethalTempo': return parseLethalTempo(rune.longDesc)?.maxStacks ?? null;
    case 'LegendAlacrity': return parseLegendAlacrity(rune.longDesc)?.maxStacks ?? null;
    case 'LegendBloodline': return parseLegendBloodline(rune.longDesc)?.maxStacks ?? null;
    case 'LegendHaste': return parseLegendHaste(rune.longDesc)?.maxStacks ?? null;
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

const clampInt = (v: number, max: number): number => Math.max(0, Math.min(max, Math.floor(v)));
const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();
const pct = (fraction: number): string => `${Math.round(fraction * 1e4) / 100}%`;
const levelFraction = (level: number): number => (clampLevel(level) - MIN_LEVEL) / (MAX_LEVEL - MIN_LEVEL);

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
  const lvlFrac = levelFraction(level);
  const stats = emptyStats();
  const effects: StackEffectLine[] = [];
  const kills = inp.kills;
  const assists = inp.assists;
  const td = kills + assists;
  const utd = Math.min(5, td);
  const melee = champion.stats.base.attackRange <= MELEE_MAX_RANGE;
  let bonusAdPercent = 0;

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
    const glory = Math.min(d.maxGlory, perKill.kill * kills + perKill.assist * assists);
    const ap = d.apPerGlory * glory;
    stats.abilityPower += ap;
    let summary = `+${f1(ap)} AP (${glory} Glory)`;
    if (d.moveSpeedPercent > 0 && glory >= d.moveSpeedAtGlory) {
      stats.moveSpeedPercent += d.moveSpeedPercent;
      summary += `, +${pct(d.moveSpeedPercent)} move speed`;
    }
    effects.push({ source: 'item', name: item.name, stacks: glory, maxStacks: d.maxGlory, summary, modelled: true, approx: false });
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
    const ad = td >= 1 ? c.base + c.perStack * td : 0;
    stats.attackDamage += ad;
    effects.push({ source: 'item', name: hubris.name, stacks: td, maxStacks: null, summary: `+${f1(ad)} AD (assumes the 90 s buff is active)`, modelled: true, approx: true });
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
      const n = c.stacksPerTakedown * td;
      stats.abilityPower += c.apPerStack * n;
      effects.push({ source: 'champion', name: 'Veigar (Phenomenal Evil Power)', stacks: n, maxStacks: null, summary: `+${f1(c.apPerStack * n)} AP`, modelled: true, approx: false });
      break;
    }
    case 'Belveth': {
      const c = CHAMPION_STACK_EFFECTS.Belveth;
      const n = c.stacksPerTakedown * td;
      const per = c.attackSpeedPerStackMin + (c.attackSpeedPerStackMax - c.attackSpeedPerStackMin) * lvlFrac;
      stats.bonusAttackSpeed += per * n;
      effects.push({ source: 'champion', name: "Bel'Veth (Death in Lavender)", stacks: n, maxStacks: null, summary: `+${pct(per * n)} attack speed (${pct(per)} per stack)`, modelled: true, approx: true });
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

  return { stats, effects, bonusAdPercent };
}
