/**
 * Item on-hit damage (bonus damage on every auto attack) and the Spellblade proc. Pure functions, no resists applied here
 * except where a multiplier is passed in. See features/item-effects.md ("On-hit damage").
 */
import type { Item } from '../types';
import { ITEM, SPELLBLADE, WIKI, byLevelBreakpoints, parseOnHitBonus, type ItemEffectInputs } from './itemEffects';

export type OnHitDamageType = 'physical' | 'magic';

export interface OnHitLine {
  itemId: string;
  itemName: string;
  /** Passive name, e.g. "Sting". */
  name: string;
  damageType: OnHitDamageType;
  /** Raw damage of one proc (Kraken Slayer: the empowered third attack). */
  perHit: number;
  /** Average per attack: Kraken Slayer = proc / 3, other lines x4/3 with Phantom Hit. */
  avgPerHit: number;
}

export interface OnHitAttacker {
  /** Champion base attack damage at the level (no items). */
  baseAd: number;
  /** Bonus attack damage (total - base). */
  bonusAd: number;
  /** Total ability power. */
  ap: number;
  /** Total max health. */
  maxHp: number;
  /** Total max mana. */
  maxMana: number;
  /** Fraction 0..1 (capped here). */
  critChance: number;
}

export interface OnHitTarget {
  maxHp: number;
  /** Fraction 0..1 of the max health that is left. */
  currentHpPercent: number;
}

export interface OnHitResult {
  lines: OnHitLine[];
  /** Sum of `avgPerHit` per damage type (before resists). */
  physical: number;
  magic: number;
  /** physical + magic. */
  total: number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Guinsoo's Phantom Hit is active when the build has Guinsoo's and its Seething Strike effect is enabled (default on). */
export function phantomHitActive(items: ReadonlyArray<Item>, inputs: ItemEffectInputs): boolean {
  return items.some((i) => i.id === ITEM.guinsoo) && (inputs.enabled[`${ITEM.guinsoo}:seething`] ?? true);
}

/**
 * On-hit lines of the items (each item id once). Without `target` the target-dependent lines are dropped for BotRK
 * (no max health known) and Kraken Slayer assumes a target at full health. On-hit damage is never crit-multiplied.
 */
export function onHitLines(
  items: ReadonlyArray<Item>, attacker: OnHitAttacker, melee: boolean, level: number, phantomHit: boolean, target?: OnHitTarget,
): OnHitResult {
  const seen = new Set<string>();
  const lines: OnHitLine[] = [];
  const hasGuinsoo = items.some((i) => i.id === ITEM.guinsoo);
  const factor = phantomHit && hasGuinsoo ? WIKI.phantomHitFactor : 1;
  const add = (item: Item, name: string, damageType: OnHitDamageType, perHit: number, avgPerHit = perHit * factor): void => {
    lines.push({ itemId: item.id, itemName: item.name, name, damageType, perHit, avgPerHit });
  };
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    switch (item.id) {
      case ITEM.recurveBow: {
        const p = parseOnHitBonus(item.description);
        if (p && p.type === 'physical') add(item, 'Sting', p.type, p.amount);
        break;
      }
      case ITEM.guinsoo: {
        const p = parseOnHitBonus(item.description);
        if (p) add(item, 'Wrath', p.type, p.amount);
        break;
      }
      case ITEM.witsEnd: add(item, 'Fray', 'magic', WIKI.witsEndOnHit); break;
      case ITEM.nashors: add(item, 'Icathian Bite', 'magic', WIKI.nashorsOnHit.base + WIKI.nashorsOnHit.ap * attacker.ap); break;
      case ITEM.terminus:
        add(item, 'Shadow', 'magic', WIKI.terminusOnHit.base + WIKI.terminusOnHit.bonusAd * Math.max(0, attacker.bonusAd) + WIKI.terminusOnHit.ap * attacker.ap);
        break;
      case ITEM.botrk:
        if (target) {
          const p = melee ? WIKI.botrkCurrentHp.melee : WIKI.botrkCurrentHp.ranged;
          add(item, "Mist's Edge", 'physical', p * target.maxHp * clamp01(target.currentHpPercent));
        }
        break;
      case ITEM.titanic: add(item, 'Cleave', 'physical', (melee ? WIKI.titanicMaxHp.melee : WIKI.titanicMaxHp.ranged) * attacker.maxHp); break;
      case ITEM.muramana: add(item, 'Shock', 'physical', WIKI.muramanaMaxMana * attacker.maxMana); break;
      case ITEM.kraken: {
        const k = WIKI.krakenProc;
        const missing = target ? 1 - clamp01(target.currentHpPercent) : 0;
        const proc = byLevelBreakpoints(k.level1, [{ level: k.from, perLevel: k.perLevel }], level) * (melee ? 1 : k.rangedMult) * (1 + WIKI.krakenMaxMissingHealthBonus * missing);
        // The empowered hit is not applied twice by Phantom Hit: no 4/3 factor.
        add(item, 'Bring It Down', 'physical', proc, proc / WIKI.krakenEvery);
        break;
      }
      default: break;
    }
  }
  const sum = (t: OnHitDamageType): number => lines.filter((l) => l.damageType === t).reduce((a, l) => a + l.avgPerHit, 0);
  const physical = sum('physical');
  const magic = sum('magic');
  return { lines, physical, magic, total: physical + magic };
}

export interface SpellbladeProc {
  itemId: string;
  itemName: string;
  damageType: OnHitDamageType;
  /** Raw damage of one proc (not crit modified). */
  perProc: number;
  /** Seconds. */
  cooldown: number;
}

/** The Spellblade proc of the build (the highest raw damage if several are present), or null. */
export function spellbladeProc(items: ReadonlyArray<Item>, attacker: OnHitAttacker): SpellbladeProc | null {
  let best: SpellbladeProc | null = null;
  for (const item of items) {
    const d = SPELLBLADE[item.id];
    if (!d) continue;
    const perProc = d.baseAd * attacker.baseAd + d.ap * attacker.ap + (d.critFlat ?? 0) * clamp01(attacker.critChance);
    if (!best || perProc > best.perProc) {
      best = { itemId: item.id, itemName: item.name, damageType: d.type, perProc, cooldown: WIKI.spellbladeCooldown };
    }
  }
  return best;
}

/** Sum of the average on-hit damage after resists: physical x `physicalMultiplier`, magic x `magicMultiplier`. */
export function onHitAfterResist(result: Pick<OnHitResult, 'physical' | 'magic'>, physicalMultiplier: number, magicMultiplier: number): number {
  return result.physical * physicalMultiplier + result.magic * magicMultiplier;
}

/** One proc after the matching resist multiplier. */
export function procAfterResist(proc: SpellbladeProc, physicalMultiplier: number, magicMultiplier: number): number {
  return proc.perProc * (proc.damageType === 'physical' ? physicalMultiplier : magicMultiplier);
}
