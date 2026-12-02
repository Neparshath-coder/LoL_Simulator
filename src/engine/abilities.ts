/**
 * Evaluates parsed abilities (see abilityParser.ts) for a build: values, cooldown after ability haste, DPS,
 * damage after resistances, heal / shield power, rank validity and self-buff stat contributions. Pure.
 */
import type { Ability, AbilitySlot, AbilityStatRef, AbilityValue, DamageType, StatBlock, StatKey, TargetHpBasis, ValueExpr } from '../types';
import { BASE_CRIT_DAMAGE } from './champion';
import { damageMultiplier } from './derived';

/** Inputs of the enemy the damage is dealt to. */
export interface TargetInputs {
  armor: number;
  magicResist: number;
  maxHp: number;
  /** Fraction 0..1 of the max health that is left. */
  currentHpPercent: number;
}

export interface AbilityContext {
  /** The champion at the build level without items (`BuildResult.base`). */
  base: StatBlock;
  /** Final stats of the build (`BuildResult.total`), without ability buffs. */
  total: StatBlock;
  level: number;
  /** Final attacks per second (`BuildResult.attackSpeed`); default `base`-less estimate of 1 when missing. */
  attackSpeed?: number;
  target?: TargetInputs;
  /** Stack counter for buff-stack based values (default 1). */
  stacks?: number;
  /** The target takes this fraction more magic damage after resists (Abyssal Mask Unmake 0.12, default 0). */
  targetMagicDamageTaken?: number;
}

const clampIndex = (i: number, len: number): number => Math.max(0, Math.min(len - 1, i));

/** Value of a stat ref for the caster. */
export function statValue(ref: AbilityStatRef, ctx: AbilityContext): number {
  const { base, total } = ctx;
  switch (ref) {
    case 'abilityPower': return total.abilityPower;
    case 'attackDamage': return total.attackDamage;
    case 'bonusAttackDamage': return total.attackDamage - base.attackDamage;
    case 'baseAttackDamage': return base.attackDamage;
    case 'maxHp': return total.hp;
    case 'bonusHp': return total.hp - base.hp;
    case 'baseHp': return base.hp;
    case 'armor': return total.armor;
    case 'bonusArmor': return total.armor - base.armor;
    case 'baseArmor': return base.armor;
    case 'magicResist': return total.magicResist;
    case 'bonusMagicResist': return total.magicResist - base.magicResist;
    case 'baseMagicResist': return base.magicResist;
    case 'attackSpeed': return ctx.attackSpeed ?? 1;
    case 'bonusAttackSpeed': return total.bonusAttackSpeed;
    case 'moveSpeed': return total.moveSpeed;
    case 'bonusMoveSpeed': return total.moveSpeed - base.moveSpeed;
    case 'baseMoveSpeed': return base.moveSpeed;
    case 'critChance': return total.critChance;
    case 'critDamage': return total.critDamage;
    case 'bonusCritDamage': return total.critDamage - BASE_CRIT_DAMAGE;
    case 'mana': return total.mana;
    case 'lethality': return total.lethality;
    case 'attackRange': return total.attackRange;
    case 'abilityHaste': return total.abilityHaste;
    case 'lifeSteal': return total.lifeSteal;
  }
}

export function targetHpValue(basis: TargetHpBasis, target: TargetInputs | undefined): number {
  if (!target) return 0;
  const cur = target.maxHp * Math.min(1, Math.max(0, target.currentHpPercent));
  return basis === 'max' ? target.maxHp : basis === 'current' ? cur : target.maxHp - cur;
}

/** Ability haste -> cooldown multiplier (`100 / (100 + AH)`). */
export function hasteMultiplier(abilityHaste: number): number {
  return 100 / (100 + Math.max(-99, abilityHaste));
}

/** The ability haste that applies to a slot: general + basic (Q/W/E) or ultimate (R) haste. */
export function slotAbilityHaste(slot: AbilitySlot, total: StatBlock): number {
  if (slot === 'R') return total.abilityHaste + total.ultimateAbilityHaste;
  if (slot === 'P') return total.abilityHaste;
  return total.abilityHaste + total.basicAbilityHaste;
}

/** Evaluates an expression for a rank (1-based) and the context's level. */
export function evaluateExpr(expr: ValueExpr, rank: number, ctx: AbilityContext, abilityHaste?: number): number {
  switch (expr.t) {
    case 'num': return expr.v;
    case 'series': {
      if (expr.by === 'rank' && rank < 1) return 0;
      const i = expr.by === 'rank' ? rank - 1 : ctx.level - 1;
      return expr.v[clampIndex(i, expr.v.length)] ?? 0;
    }
    case 'stat': return statValue(expr.stat, ctx);
    case 'targetHp': return targetHpValue(expr.basis, ctx.target);
    case 'stacks': return ctx.stacks ?? 1;
    case 'cooldownScale': return hasteMultiplier(abilityHaste ?? ctx.total.abilityHaste);
    case 'sum': return expr.args.reduce((s, a) => s + evaluateExpr(a, rank, ctx, abilityHaste), 0);
    case 'prod': return expr.args.reduce((p, a) => p * evaluateExpr(a, rank, ctx, abilityHaste), 1);
    case 'clamp': {
      let v = evaluateExpr(expr.arg, rank, ctx, abilityHaste);
      if (expr.min !== null) v = Math.max(expr.min, v);
      if (expr.max !== null) v = Math.min(expr.max, v);
      return v;
    }
    case 'unparsed': return 0;
  }
}

export function evaluateValue(value: AbilityValue, rank: number, ctx: AbilityContext, slot?: AbilitySlot): number {
  return evaluateExpr(value.expr, rank, ctx, slot ? slotAbilityHaste(slot, ctx.total) : undefined);
}

// ---------------------------------------------------------------------------
// Linear display form: "80 (+80% AP)"
// ---------------------------------------------------------------------------

export interface LinearForm {
  flat: number;
  /** Coefficient per stat (0.8 = 80 %). */
  stats: Partial<Record<AbilityStatRef, number>>;
  /** Coefficient per target health basis (0.06 = 6 % of the target's max health). */
  target: Partial<Record<TargetHpBasis, number>>;
}

const isConstant = (l: LinearForm): boolean => Object.keys(l.stats).length === 0 && Object.keys(l.target).length === 0;

function scaleForm(l: LinearForm, k: number): LinearForm {
  const stats: LinearForm['stats'] = {};
  for (const [s, c] of Object.entries(l.stats)) stats[s as AbilityStatRef] = c * k;
  const target: LinearForm['target'] = {};
  for (const [s, c] of Object.entries(l.target)) target[s as TargetHpBasis] = c * k;
  return { flat: l.flat * k, stats, target };
}

function addForms(a: LinearForm, b: LinearForm): LinearForm {
  const stats = { ...a.stats };
  for (const [s, c] of Object.entries(b.stats)) stats[s as AbilityStatRef] = (stats[s as AbilityStatRef] ?? 0) + c;
  const target = { ...a.target };
  for (const [s, c] of Object.entries(b.target)) target[s as TargetHpBasis] = (target[s as TargetHpBasis] ?? 0) + c;
  return { flat: a.flat + b.flat, stats, target };
}

/**
 * Splits an expression into `flat + Σ coefficient × stat (+ Σ coefficient × target health)` for a rank / level.
 * Returns null when the expression is not linear (stat times stat, clamp of a stat, cooldown scaling, unparsed parts).
 */
export function linearize(expr: ValueExpr, rank: number, level: number, stacks = 1): LinearForm | null {
  const ctx = { level } as AbilityContext;
  switch (expr.t) {
    case 'num': return { flat: expr.v, stats: {}, target: {} };
    case 'series': return { flat: evaluateExpr(expr, rank, ctx), stats: {}, target: {} };
    case 'stat': return { flat: 0, stats: { [expr.stat]: 1 }, target: {} };
    case 'targetHp': return { flat: 0, stats: {}, target: { [expr.basis]: 1 } };
    case 'stacks': return { flat: stacks, stats: {}, target: {} };
    case 'sum': {
      let acc: LinearForm = { flat: 0, stats: {}, target: {} };
      for (const a of expr.args) {
        const l = linearize(a, rank, level, stacks);
        if (!l) return null;
        acc = addForms(acc, l);
      }
      return acc;
    }
    case 'prod': {
      let acc: LinearForm = { flat: 1, stats: {}, target: {} };
      for (const a of expr.args) {
        const l = linearize(a, rank, level, stacks);
        if (!l) return null;
        if (isConstant(l)) acc = scaleForm(acc, l.flat);
        else if (isConstant(acc)) acc = scaleForm(l, acc.flat);
        else return null;
      }
      return acc;
    }
    case 'clamp': {
      const l = linearize(expr.arg, rank, level, stacks);
      if (!l || !isConstant(l)) return null;
      let v = l.flat;
      if (expr.min !== null) v = Math.max(expr.min, v);
      if (expr.max !== null) v = Math.min(expr.max, v);
      return { flat: v, stats: {}, target: {} };
    }
    default: return null;
  }
}

export interface ValueBreakdown {
  /** Flat part per rank (index 0 = rank 1). */
  flat: number[];
  scalings: Array<{ stat: AbilityStatRef | `target:${TargetHpBasis}`; ratios: number[] }>;
}

/** All ranks of a value as "80 / 125 / 170 (+80% AP)" data, or null when the value is not linear. */
export function describeValue(value: AbilityValue, maxRank: number, level: number): ValueBreakdown | null {
  const forms: LinearForm[] = [];
  for (let r = 1; r <= maxRank; r++) {
    const l = linearize(value.expr, r, level);
    if (!l) return null;
    forms.push(l);
  }
  const keys = new Set<string>();
  for (const f of forms) {
    for (const s of Object.keys(f.stats)) keys.add(s);
    for (const s of Object.keys(f.target)) keys.add(`target:${s}`);
  }
  const scalings: ValueBreakdown['scalings'] = [...keys].map((k) => ({
    stat: k as AbilityStatRef | `target:${TargetHpBasis}`,
    ratios: forms.map((f) => (k.startsWith('target:') ? f.target[k.slice(7) as TargetHpBasis] : f.stats[k as AbilityStatRef]) ?? 0),
  }));
  return { flat: forms.map((f) => f.flat), scalings };
}

// ---------------------------------------------------------------------------
// Cooldown, DPS, resistances
// ---------------------------------------------------------------------------

/** Cooldown (seconds) after ability haste at a rank; null when the ability has no cooldown (or the rank is below 1). */
export function abilityCooldown(ability: Ability, rank: number, ctx: AbilityContext): number | null {
  if (rank < 1) return null;
  if (ability.cooldown.length === 0) {
    // Cooldown given as a calculation (Aphelios weapons): its own `cooldownScale` applies the slot's haste.
    const cdv = ability.cooldownValueId ? ability.values.find((v) => v.id === ability.cooldownValueId) : undefined;
    if (!cdv) return null;
    const v = evaluateValue(cdv, rank, ctx, ability.slot);
    return v > 0 ? v : null;
  }
  const raw = ability.cooldown[clampIndex(rank - 1, ability.cooldown.length)] ?? 0;
  if (raw <= 0) return null;
  return ability.cooldownIgnoresHaste ? raw : raw * hasteMultiplier(slotAbilityHaste(ability.slot, ctx.total));
}

export interface EffectiveCooldown {
  /** Seconds between uses for sustained damage: the cooldown, or the charge recharge time when that is longer. */
  seconds: number;
  /** The plain cooldown after haste (null if none). */
  cooldown: number | null;
  /** Seconds to regain one charge after haste (charge abilities only). */
  recharge: number | null;
  /** True when the recharge time, not the cooldown, limits the use rate (Teemo R: 0.25 s cooldown, 35 s recharge). */
  limitedByCharges: boolean;
}

/** `max(cooldown, recharge time per charge)`, both after haste. Null when neither exists. */
export function effectiveCooldown(ability: Ability, rank: number, ctx: AbilityContext): EffectiveCooldown | null {
  const cd = abilityCooldown(ability, rank, ctx);
  let recharge: number | null = null;
  const ch = ability.charges;
  if (ch && ch.rechargeTime.length > 0 && rank >= 1) {
    const raw = ch.rechargeTime[clampIndex(rank - 1, ch.rechargeTime.length)] ?? 0;
    if (raw > 0) recharge = ch.rechargeIgnoresHaste ? raw : raw * hasteMultiplier(slotAbilityHaste(ability.slot, ctx.total));
  }
  if (cd === null && recharge === null) return null;
  const seconds = Math.max(cd ?? 0, recharge ?? 0);
  return { seconds, cooldown: cd, recharge, limitedByCharges: recharge !== null && recharge > (cd ?? 0) };
}

/** Resistance after penetration: percent first, then flat (lethality is flat, it does not scale with level). */
export function effectiveResist(resist: number, percentPen: number, flatPen: number): number {
  if (resist <= 0) return resist;
  const afterPercent = resist * (1 - Math.min(1, Math.max(0, percentPen)));
  return Math.max(0, afterPercent - Math.max(0, flatPen));
}

/** True when damage after resistances cannot be computed because the damage type is not known (undefined or mixed). */
export const isTypeUnknown = (type: DamageType | undefined): boolean => type === undefined || type === 'mixed';

/** Damage after the target's resistances and the build's penetration. True damage and unknown / mixed types are not reduced (see `isTypeUnknown`). */
export function damageAfterResist(amount: number, type: DamageType | undefined, ctx: AbilityContext): number {
  const t = ctx.target;
  if (!t || type === 'true' || isTypeUnknown(type)) return amount;
  if (type === 'physical') {
    const r = effectiveResist(t.armor, ctx.total.armorPenPercent, ctx.total.lethality);
    return amount * damageMultiplier(r);
  }
  const r = effectiveResist(t.magicResist, ctx.total.magicPenPercent, ctx.total.magicPenFlat);
  const taken = ctx.targetMagicDamageTaken ?? 0;
  return taken > 0 ? amount * damageMultiplier(r) * (1 + taken) : amount * damageMultiplier(r);
}

/** Heal and shield amounts are scaled by the build's heal and shield power. */
export function applyHealShieldPower(amount: number, total: StatBlock): number {
  return amount * (1 + total.healShieldPower);
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** `v` is `w` times a constant below 1 (Darius Q handle = blade x 0.35): an alternate view / reduced hit, not extra damage. */
function isReducedCopy(v: AbilityValue, w: AbilityValue): boolean {
  if (v === w || v.expr.t !== 'prod') return false;
  const wArgs = w.expr.t === 'prod' ? w.expr.args : [w.expr];
  const args = v.expr.args;
  if (args.length !== wArgs.length + 1) return false;
  const last = args[args.length - 1]!;
  return last.t === 'num' && last.v < 1 && last.v > 0 && sameJson(args.slice(0, -1), wArgs);
}

/**
 * Damage values that make up one cast. Left out: min / max / per tick / per second / empowered variants / caps / maxTotal /
 * secondary / percent amplifiers (`role: 'amp'`), the per-hit views of a "total" value (same name without "total", e.g.
 * `damagecalc` next to `totaldamagecalc`) and reduced copies of another value (blade x 0.35). Independent components
 * (Teemo E impact next to its total DoT) stay.
 */
export function castDamageValues(ability: Ability): AbilityValue[] {
  const damage = ability.values.filter((v) => v.kind === 'damage');
  const candidates = damage.filter((v) => v.role === undefined || v.role === 'total' || v.role === 'bonus' || v.role === 'perHit' || v.role === 'perStack');
  const stems = new Set(candidates.filter((v) => v.role === 'total').map((v) => v.id.replace('total', '')));
  return candidates.filter((v) => !(v.role !== 'total' && stems.has(v.id)) && (v.role === 'perStack' || !candidates.some((w) => w !== v && isReducedCopy(v, w))));
}

export interface DamageLine {
  value: AbilityValue;
  amount: number;
  afterResist: number;
  /** The damage type is unknown / mixed: `afterResist` equals `amount` and the UI should mark it. */
  typeUnknown: boolean;
}

export interface AbilityDamage {
  lines: DamageLine[];
  total: number;
  totalAfterResist: number;
  /** True when a value uses the target's health but no target was given. */
  needsTarget: boolean;
  /** True when some line has an unknown / mixed damage type (not reduced by resistances). */
  hasUnknownType: boolean;
}

const hasStacks = (e: ValueExpr): boolean => e.t === 'stacks' || ((e.t === 'sum' || e.t === 'prod') && e.args.some(hasStacks)) || (e.t === 'clamp' && hasStacks(e.arg));

const usesTarget = (e: ValueExpr): boolean =>
  e.t === 'targetHp' || ((e.t === 'sum' || e.t === 'prod') && e.args.some(usesTarget)) || (e.t === 'clamp' && usesTarget(e.arg));

/** Damage of one cast at a rank (the `castDamageValues`, or the given values). */
export function abilityDamage(ability: Ability, rank: number, ctx: AbilityContext, values: ReadonlyArray<AbilityValue> = castDamageValues(ability)): AbilityDamage {
  const lines: DamageLine[] = [];
  let needsTarget = false;
  for (const value of values) {
    // Per-stack damage (Twitch E, Varus W, Yasuo E) counts once per stack of ctx.stacks (default 1).
    const amount = evaluateValue(value, rank, ctx, ability.slot) * (value.role === 'perStack' && !hasStacks(value.expr) ? ctx.stacks ?? 1 : 1);
    if (!ctx.target && usesTarget(value.expr)) needsTarget = true;
    lines.push({ value, amount, afterResist: damageAfterResist(amount, value.damageType, ctx), typeUnknown: isTypeUnknown(value.damageType) });
  }
  return {
    lines,
    total: lines.reduce((s, l) => s + l.amount, 0),
    totalAfterResist: lines.reduce((s, l) => s + l.afterResist, 0),
    needsTarget,
    hasUnknownType: lines.some((l) => l.typeUnknown),
  };
}

/**
 * `damage / effective cooldown` (cooldown after haste, or the charge recharge time when that is longer; see `effectiveCooldown`).
 * Null without damage or cooldown.
 */
export function abilityDps(ability: Ability, rank: number, ctx: AbilityContext): { dps: number; dpsAfterResist: number; cooldown: EffectiveCooldown; hasUnknownType: boolean } | null {
  const cd = effectiveCooldown(ability, rank, ctx);
  if (!cd || cd.seconds <= 0) return null;
  const d = abilityDamage(ability, rank, ctx);
  if (d.lines.length === 0) return null;
  return { dps: d.total / cd.seconds, dpsAfterResist: d.totalAfterResist / cd.seconds, cooldown: cd, hasUnknownType: d.hasUnknownType };
}

/**
 * The finite window (seconds) over which an ability's damage is dealt: the duration value of the damage
 * ("over {{ x }} seconds") or a fixed channel time. Null for passives, toggles, passive-style effects ("Passive: ... over N seconds",
 * or abilities with no real cooldown and no channel / charges) and permanent effects.
 */
export function activeWindow(ability: Ability, rank: number, ctx: AbilityContext): { seconds: number; values: AbilityValue[] } | null {
  if (ability.slot === 'P' || ability.isToggle || rank < 1) return null;
  const hasRealCooldown = ability.cooldown.some((c) => c > 0.5) || !!ability.cooldownValueId;
  if (!hasRealCooldown && !ability.channelDuration && !ability.charges) return null;
  const cast = new Set(castDamageValues(ability));
  // Only values that carry the window count: a cast with a windowed part and an instant part (Nunu E snowball + root) uses the
  // windowed values alone for DPS while active, and all cast damage for DPS over the cooldown.
  const linked = ability.values.filter((v) => cast.has(v) && v.overDuration && !v.passiveEffect);
  for (const v of linked) {
    const dur = ability.values.find((d) => d.id === v.overDuration);
    if (!dur) continue;
    const seconds = evaluateValue(dur, rank, ctx, ability.slot);
    if (seconds > 0) return { seconds, values: linked.filter((l) => l.overDuration === v.overDuration) };
  }
  if (ability.channelDuration && ability.channelDuration > 0) return { seconds: ability.channelDuration, values: [...cast] };
  return null;
}

/** Damage per second while the ability is active (`damage / window`); null when the ability has no finite window. */
export function abilityActiveDps(ability: Ability, rank: number, ctx: AbilityContext): { dps: number; dpsAfterResist: number; seconds: number } | null {
  const w = activeWindow(ability, rank, ctx);
  if (!w) return null;
  const d = abilityDamage(ability, rank, ctx, w.values);
  if (d.lines.length === 0) return null;
  return { dps: d.total / w.seconds, dpsAfterResist: d.totalAfterResist / w.seconds, seconds: w.seconds };
}

// ---------------------------------------------------------------------------
// Heals, shields, buffs
// ---------------------------------------------------------------------------

/** A heal or shield value with heal & shield power applied (lifesteal-like percent values are classified `other`, so they never get it). */
export function healOrShieldAmount(value: AbilityValue, rank: number, ctx: AbilityContext, slot?: AbilitySlot): number {
  return applyHealShieldPower(evaluateValue(value, rank, ctx, slot), ctx.total);
}

export interface BuffOptions {
  /** Only these value ids (the UI checkboxes). */
  only?: ReadonlySet<string>;
  /** Also include buffs that go to allies / "the target" (default: self buffs only). */
  includeAllies?: boolean;
}

/**
 * Stats a self-buff adds (to be put in a "From abilities" StatBlock). `buffStat` keys are StatBlock keys;
 * values are fractions for percent stats. Only `kind: 'buff'` values aimed at the caster are included (`target` self or none);
 * buffs for allies / "the target" need `includeAllies`. Tooltip-only and unparsed values are skipped.
 */
export function buffStats(ability: Ability, rank: number, ctx: AbilityContext, options: BuffOptions = {}): Partial<StatBlock> {
  const out: Partial<StatBlock> = {};
  for (const v of ability.values) {
    if (v.kind !== 'buff' || !v.buffStat || v.unparsed || v.tooltipOnly) continue;
    // Per-stack values (Garen W resist per stack) need the stack count: skipped unless the context gives `stacks`.
    if (hasStacks(v.expr) && ctx.stacks === undefined) continue;
    if (v.target === 'enemy') continue;
    if (v.target === 'ally' && !options.includeAllies) continue;
    if (options.only && !options.only.has(v.id)) continue;
    const key: StatKey = v.buffStat;
    out[key] = (out[key] ?? 0) + evaluateValue(v, rank, ctx, ability.slot);
  }
  return out;
}


// ---------------------------------------------------------------------------
// Rank validity
// ---------------------------------------------------------------------------

export interface RankEntry {
  slot: Exclude<AbilitySlot, 'P'>;
  rank: number;
  maxRank: number;
}

export interface RankWarning {
  code: 'sum' | 'basic' | 'ultimate' | 'max';
  slot?: Exclude<AbilitySlot, 'P'>;
  message: string;
}

/** Highest rank the ultimate may have at a level (1 at 6, 2 at 11, 3 at 16). */
export function maxUltimateRank(level: number): number {
  return level >= 16 ? 3 : level >= 11 ? 2 : level >= 6 ? 1 : 0;
}

/** Skill point rules: sum of ranks <= level, basic abilities <= ceil(level / 2), R by level, each ability <= its own max rank. */
export function validateRanks(ranks: ReadonlyArray<RankEntry>, level: number): RankWarning[] {
  const warnings: RankWarning[] = [];
  const sum = ranks.reduce((s, r) => s + r.rank, 0);
  if (sum > level) warnings.push({ code: 'sum', message: `${sum} skill points spent but only ${level} available at level ${level}.` });
  const basicMax = Math.ceil(level / 2);
  for (const r of ranks) {
    if (r.rank > r.maxRank) warnings.push({ code: 'max', slot: r.slot, message: `${r.slot} rank ${r.rank} is above its maximum rank ${r.maxRank}.` });
    if (r.slot === 'R') {
      if (r.rank > maxUltimateRank(level)) warnings.push({ code: 'ultimate', slot: 'R', message: `R rank ${r.rank} is not possible at level ${level} (max ${maxUltimateRank(level)}).` });
    } else if (r.rank > basicMax) {
      warnings.push({ code: 'basic', slot: r.slot, message: `${r.slot} rank ${r.rank} is not possible at level ${level} (max ${basicMax}).` });
    }
  }
  return warnings;
}
