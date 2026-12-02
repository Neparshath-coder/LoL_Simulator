/**
 * View model of an ability for the UI: rows of text parts (value, damage type, flags) for the Champions page (all ranks,
 * wiki style "80 / 125 / 170 (+80% AP)") and for the Build Calculator (one rank, evaluated for the build). Pure; the React
 * components only render these rows.
 */
import type { Ability, AbilitySlot, AbilityStatRef, AbilityValue, Champion, DamageType, StatKey, TargetHpBasis, ValueExpr, ValueKind } from '../types';
import {
  abilityActiveDps, abilityCooldown, abilityDamage, abilityDps, buffStats, castDamageValues, describeValue, effectiveCooldown, evaluateValue,
  healOrShieldAmount, linearize, type AbilityContext, type TargetInputs, type LinearForm, type ValueBreakdown,
} from './abilities';
import { parseTokenName } from './abilityTooltip';
import { ATTACK_SPEED_CAP, attackSpeed, attackSpeedRatioOf, championStatsAtLevel } from './champion';

// ---------------------------------------------------------------------------
// Number formatting
// ---------------------------------------------------------------------------

/** At most 2 decimals, no trailing zeros, thousands separator. */
export function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '?';
  const r = Math.round(n * 100) / 100;
  return (r === 0 ? 0 : r).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** `[80, 125, 170]` -> "80 / 125 / 170"; all equal -> one number. `unit` is appended once (" s", "%"). */
export function fmtRanks(values: ReadonlyArray<number>, unit = ''): string {
  if (values.length === 0) return '';
  const same = values.every((v) => v === values[0]);
  return `${(same ? [values[0]!] : values).map(fmtNum).join(' / ')}${unit}`;
}

const pickRank = <T,>(arr: ReadonlyArray<T>, rank: number): T | undefined => arr[Math.max(0, Math.min(arr.length - 1, rank - 1))];

export const STAT_REF_LABEL: Record<AbilityStatRef, string> = {
  abilityPower: 'AP', attackDamage: 'AD', bonusAttackDamage: 'bonus AD', baseAttackDamage: 'base AD',
  maxHp: 'max HP', bonusHp: 'bonus HP', baseHp: 'base HP',
  armor: 'armor', bonusArmor: 'bonus armor', baseArmor: 'base armor',
  magicResist: 'MR', bonusMagicResist: 'bonus MR', baseMagicResist: 'base MR',
  attackSpeed: 'attack speed', bonusAttackSpeed: 'bonus AS',
  moveSpeed: 'MS', bonusMoveSpeed: 'bonus MS', baseMoveSpeed: 'base MS',
  critChance: 'crit chance', critDamage: 'crit damage', bonusCritDamage: 'bonus crit damage',
  mana: 'mana', lethality: 'lethality', attackRange: 'attack range', abilityHaste: 'ability haste', lifeSteal: 'life steal',
};

const TARGET_HP_LABEL: Record<TargetHpBasis, string> = { max: "target's max HP", current: "target's current HP", missing: "target's missing HP" };

export const STAT_KEY_LABEL: Record<StatKey, string> = {
  hp: 'health', mana: 'mana', hpRegen: 'health regen', manaRegen: 'mana regen', baseHpRegenPercent: 'base health regen', baseManaRegenPercent: 'base mana regen',
  armor: 'armor', magicResist: 'magic resist', attackDamage: 'attack damage', abilityPower: 'ability power', bonusAttackSpeed: 'attack speed',
  moveSpeed: 'move speed', moveSpeedPercent: 'move speed %', attackRange: 'attack range', critChance: 'crit chance', critDamage: 'crit damage',
  lifeSteal: 'life steal', omnivamp: 'omnivamp', abilityHaste: 'ability haste', basicAbilityHaste: 'basic ability haste', ultimateAbilityHaste: 'ultimate ability haste',
  summonerSpellHaste: 'summoner spell haste', lethality: 'lethality', armorPenPercent: 'armor penetration %', magicPenFlat: 'magic penetration',
  magicPenPercent: 'magic penetration %', healShieldPower: 'heal and shield power', tenacity: 'tenacity', goldPer10: 'gold per 10s',
};

function breakdownLabel(stat: AbilityStatRef | `target:${TargetHpBasis}`): string {
  return stat.startsWith('target:') ? TARGET_HP_LABEL[stat.slice(7) as TargetHpBasis] : STAT_REF_LABEL[stat as AbilityStatRef];
}

/** "+80% AP +10% bonus AD" (ratios per rank joined with " / " when they change). */
export function scalingText(b: ValueBreakdown): string {
  return b.scalings.map((s) => `+${fmtRanks(s.ratios.map((r) => r * 100), '%')} ${breakdownLabel(s.stat)}`).join(' ');
}

function formText(l: LinearForm, percent: boolean): string {
  const k = percent ? 100 : 1;
  const parts: string[] = [];
  if (l.flat !== 0) parts.push(fmtNum(l.flat * k) + (percent ? '%' : ''));
  for (const [s, c] of Object.entries(l.stats)) parts.push(`${fmtNum((c ?? 0) * 100)}% ${STAT_REF_LABEL[s as AbilityStatRef]}`);
  for (const [s, c] of Object.entries(l.target)) parts.push(`${fmtNum((c ?? 0) * 100)}% ${TARGET_HP_LABEL[s as TargetHpBasis]}`);
  return parts.length ? parts.join(' + ') : '0';
}

// ---------------------------------------------------------------------------
// Row model
// ---------------------------------------------------------------------------

export type Tone = DamageType | 'heal' | 'shield' | 'cc' | 'muted' | 'warn';

export interface ViewPart {
  text: string;
  tone?: Tone;
  title?: string;
  unparsed?: boolean;
  inferred?: boolean;
}

export interface ViewRow {
  key: string;
  label: string;
  parts: ViewPart[];
  /** Section of the table: plain facts, the ability's values, computed totals. */
  group: 'info' | 'value' | 'summary';
  /** Build mode: the id of a self-buff value the UI can switch on (see `buffKey`). */
  buffId?: string;
}

export interface ViewInput {
  ctx: AbilityContext;
  /** Rank to evaluate at (Build Calculator). Undefined = show every rank (Champions page). */
  rank?: number;
}

const part = (text: string, extra: Partial<ViewPart> = {}): ViewPart => ({ text, ...extra });
const muted = (text: string, title?: string): ViewPart => part(text, { tone: 'muted', title });

export function firstUnparsed(e: ValueExpr): Extract<ValueExpr, { t: 'unparsed' }> | null {
  switch (e.t) {
    case 'unparsed': return e;
    case 'sum': case 'prod':
      for (const a of e.args) { const u = firstUnparsed(a); if (u) return u; }
      return null;
    case 'clamp': return firstUnparsed(e.arg);
    default: return null;
  }
}

const SCRIPT_VALUE = 'script value';

function isJson(text: string): boolean {
  try { JSON.parse(text); return true; } catch { return false; }
}

function rawText(v: AbilityValue): { text: string; why: string } {
  const u = firstUnparsed(v.expr);
  const src = v.raw !== undefined ? v.raw : u?.raw;
  let text = '';
  if (src !== undefined) {
    if (typeof src === 'object' && src !== null) text = SCRIPT_VALUE;
    else if (typeof src === 'string' && /^\s*[{[]/.test(src) && isJson(src)) text = SCRIPT_VALUE;
    else text = String(src);
  }
  if (!text) text = '?';
  if (text.length > 90) text = `${text.slice(0, 90)}...`;
  return { text, why: u?.why ?? v.note ?? 'The parser could not resolve this value.' };
}

/** Unparsed value: raw text, flagged. */
function unparsedPart(v: AbilityValue): ViewPart {
  const r = rawText(v);
  return part(r.text, { unparsed: true, title: `Unparsed: ${r.why}` });
}

const isUnparsed = (v: AbilityValue): boolean => !!v.unparsed || firstUnparsed(v.expr) !== null;

const usesStatOrTarget = (e: ValueExpr): boolean =>
  e.t === 'stat' || e.t === 'targetHp' || ((e.t === 'sum' || e.t === 'prod') && e.args.some(usesStatOrTarget)) || (e.t === 'clamp' && usesStatOrTarget(e.arg));

/** A percent value is printed x100 with "%" only when the number itself is a percent; "% of a stat / of the target's health" is an amount. */
const isPlainPercent = (v: AbilityValue): boolean => !!v.percent && !usesStatOrTarget(v.expr);

function unitOf(v: AbilityValue): string {
  return isPlainPercent(v) ? '%' : v.seconds ? ' s' : '';
}

const NAME_WORDS = new Set([
  'total', 'base', 'flat', 'damage', 'health', 'shield', 'healing', 'heal', 'duration', 'cooldown', 'slow', 'stun', 'bonus', 'amount', 'percent',
  'buff', 'debuff', 'speed', 'move', 'movement', 'attack', 'attacks', 'ability', 'power', 'armor', 'resist', 'reduction', 'stack', 'stacks', 'empowered',
  'initial', 'burst', 'minion', 'monster', 'scaling', 'block', 'return', 'aura', 'life', 'time', 'range', 'radius', 'decay', 'heat', 'overheat',
  'overheating', 'max', 'min', 'mini', 'per', 'mana', 'cost', 'count', 'tick', 'second', 'seconds', 'effect', 'window', 'extra', 'bolt', 'missile',
  'target', 'minimum', 'maximum', 'calc', 'calculated', 'secondary', 'penalty', 'num', 'number', 'hits', 'hit',
]);

/**
 * Value names come lower-cased without spaces ("Totaldamage"): split them with a small word list ("Total damage").
 * Picks the split with the fewest unknown letters (known words win, unknown parts stay together);
 * hashed names ("{Ee06b7fb}") become "Unknown value".
 */
export function prettyName(name: string): string {
  if (/^\{[0-9a-f]+\}$/i.test(name.trim())) return 'Unknown value';
  if (/[\s_{]/.test(name) || /[a-z][A-Z]/.test(name)) return name;
  const s = name.toLowerCase();
  const n = s.length;
  // best[i] = cheapest split of s[i..]: 1 per known word, 3 per unknown letter (+20 when an unknown run has fewer than 3 letters).
  const best: Array<{ cost: number; next: number }> = Array.from({ length: n + 1 }, () => ({ cost: Infinity, next: n }));
  best[n] = { cost: 0, next: n };
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j <= n; j++) {
      const piece = s.slice(i, j);
      const cost = NAME_WORDS.has(piece) ? 1 : 3 * (j - i) + (j - i < 3 ? 20 : 0) + 1;
      if (cost + best[j]!.cost < best[i]!.cost) best[i] = { cost: cost + best[j]!.cost, next: j };
    }
  }
  const words: string[] = [];
  for (let i = 0; i < n; i = best[i]!.next) words.push(s.slice(i, best[i]!.next));
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** All ranks of a value: "80 / 125 / 170 (+80% AP)". */
function allRanksParts(v: AbilityValue, maxRank: number, slot: AbilitySlot, ctx: AbilityContext): ViewPart[] {
  if (isUnparsed(v)) return [unparsedPart(v)];
  const k = isPlainPercent(v) ? 100 : 1;
  const unit = unitOf(v);
  const b = describeValue(v, maxRank, ctx.level);
  if (b) {
    const flat = b.flat.map((x) => x * k);
    const sc = scalingText(b);
    if (flat.every((x) => x === 0) && sc) return [part(sc)];
    return [part(fmtRanks(flat, unit) + (sc ? ` (${sc})` : ''))];
  }
  const vals: number[] = [];
  for (let r = 1; r <= maxRank; r++) vals.push(evaluateValue(v, r, ctx, slot) * k);
  return [part(`~${fmtRanks(vals, unit)}`, { title: `Not a plain scaling formula: evaluated with the stats at level ${ctx.level}.` })];
}

const KIND_ORDER: ValueKind[] = [
  'damage', 'execute', 'minionModifier', 'monsterModifier', 'onHit', 'shield', 'heal', 'cc', 'slow', 'damageReduction', 'buff', 'debuff',
  'duration', 'recastWindow', 'immunity', 'count', 'cooldownRefund', 'resourceRefund', 'range', 'radius', 'other',
];

const CC_LABEL: Record<string, string> = { knockup: 'knock-up', knockback: 'knock-back' };
const ccLabel = (t: string): string => CC_LABEL[t] ?? t;

const ROLE_LABEL: Partial<Record<NonNullable<AbilityValue['role']>, string>> = {
  perHit: 'per hit', perTick: 'per tick', perSecond: 'per second', maxTotal: 'maximum', min: 'minimum', max: 'maximum', bonus: 'bonus',
  empowered: 'empowered', cap: 'cap', secondary: 'secondary', amp: 'damage modifier', perStack: 'per stack',
};

/** Key used by the Build Calculator checkboxes of self-buffs. */
export const buffKey = (ability: Ability, value: AbilityValue): string => `${ability.id}|${ability.values.indexOf(value)}|${value.id}`;

/** True when `buffStats` would add this value for the caster (self buff, parsed, not per-stack without stacks). */
export function isSelectableBuff(ability: Ability, v: AbilityValue, ctx: AbilityContext): boolean {
  if (v.kind !== 'buff' || !v.buffStat || !ability.values.includes(v)) return false;
  return v.buffStat in buffStats({ ...ability, values: [v] }, 1, ctx);
}

interface AbilityLike {
  slot: AbilitySlot;
  maxRank: number;
}

function valueRow(ability: Ability, owner: AbilityLike, v: AbilityValue, index: number, input: ViewInput, castSet: ReadonlySet<AbilityValue>): ViewRow {
  const { ctx, rank } = input;
  const key = `${v.id}-${index}`;
  const parts: ViewPart[] = [];
  let buffId: string | undefined;
  const k = isPlainPercent(v) ? 100 : 1;
  const unit = unitOf(v);

  // Value text
  if (rank === undefined) {
    parts.push(...allRanksParts(v, owner.maxRank, owner.slot, ctx));
  } else if (isUnparsed(v)) {
    parts.push(unparsedPart(v));
  } else {
    let amount: number;
    let afterResist: number | null = null;
    if (v.kind === 'damage') {
      const line = abilityDamage(ability, rank, ctx, [v]).lines[0]!;
      amount = line.amount;
      if (ctx.target && !line.typeUnknown && v.damageType !== 'true') afterResist = line.afterResist;
    } else if (v.kind === 'heal' || v.kind === 'shield') {
      amount = healOrShieldAmount(v, rank, ctx, owner.slot);
    } else {
      amount = evaluateValue(v, rank, ctx, owner.slot);
    }
    const lin = linearize(v.expr, rank, ctx.level, ctx.stacks ?? 1);
    parts.push(part(`${fmtNum(amount * k)}${unit}`, lin ? { title: formText(lin, isPlainPercent(v)) } : undefined));
    if (afterResist !== null && Math.abs(afterResist - amount) > 1e-9) parts.push(part(`-> ${fmtNum(afterResist)} after resistances`, { tone: 'muted' }));
    if ((v.kind === 'heal' || v.kind === 'shield') && ctx.total.healShieldPower !== 0) parts.push(muted('(with heal and shield power)'));
    if (v.kind === 'buff' && isSelectableBuff(ability, v, ctx)) buffId = buffKey(ability, v);
  }

  // Kind specific tags
  if (v.kind === 'damage') {
    if (v.damageType) {
      const inferred = v.damageTypeSource === 'inferred';
      parts.push(part(`${v.damageType}${inferred ? '?' : ''}`, {
        tone: v.damageType, inferred,
        title: inferred ? 'Damage type guessed from the scalings (no tooltip tag or data type).' : `Damage type ${v.damageType}.`,
      }));
    } else {
      parts.push(muted('type unknown', 'No damage type in the data: not reduced by resistances.'));
    }
    if (rank !== undefined && v.damageType === 'mixed') parts.push(muted('(mixed, not reduced)'));
    if (v.role && ROLE_LABEL[v.role]) parts.push(muted(`(${ROLE_LABEL[v.role]})`));
    if (v.role !== 'amp' && !castSet.has(v)) parts.push(muted('not in cast total', 'Left out of "Damage per cast" (min / max / per tick / alternate view of another value).'));
  } else if (v.kind === 'heal' || v.kind === 'shield') {
    parts.push(part(v.kind, { tone: v.kind }));
    if (v.target && v.target !== 'self') parts.push(muted(`(${v.target})`));
  } else if (v.kind === 'cc' || v.kind === 'slow') {
    parts.push(part(v.kind === 'slow' ? 'slow' : ccLabel(v.ccType ?? 'cc'), { tone: 'cc' }));
  } else if (v.kind === 'buff') {
    const label = v.buffStat ? STAT_KEY_LABEL[v.buffStat] : 'buff';
    parts.push(muted(parts[0]?.text.endsWith('%') && label.endsWith(' %') ? label.slice(0, -2) : label));
    if (v.target && v.target !== 'self') parts.push(muted(`(${v.target})`));
    if (v.target === 'enemy') parts.push(muted('(enemy)'));
  } else if (v.kind === 'debuff') {
    parts.push(muted('on enemy'));
  }
  if (v.passiveEffect) parts.push(muted('(passive part)'));
  if (v.derived) parts.push(muted('(derived)', 'Built from per-second damage times the duration.'));
  if (v.tooltipOnly) parts.push(muted('(tooltip)'));
  return { key, label: prettyName(v.name || v.id), parts, group: 'value', buffId };
}

/** Rows of a list of values (an ability's `values` or the Aphelios weapon attack's), in a stable kind order. */
export function valueRows(ability: Ability, values: ReadonlyArray<AbilityValue>, input: ViewInput): ViewRow[] {
  const castSet = new Set(castDamageValues(ability));
  const visible = values.map((v, i) => ({ v, i })).filter(({ v }) => (!v.tooltipOnly || isUnparsed(v) || v.kind === 'damage') && v.id !== ability.cooldownValueId);
  visible.sort((a, b) => KIND_ORDER.indexOf(a.v.kind) - KIND_ORDER.indexOf(b.v.kind) || a.i - b.i);
  return visible.map(({ v, i }) => valueRow(ability, ability, v, i, input, castSet));
}

// ---------------------------------------------------------------------------
// Ability level rows
// ---------------------------------------------------------------------------

function perRank(ability: Ability, input: ViewInput, f: (rank: number) => number | null): number[] | number | null {
  if (input.rank !== undefined) return f(input.rank);
  const out: number[] = [];
  for (let r = 1; r <= Math.max(1, ability.maxRank); r++) {
    const x = f(r);
    if (x === null) return null;
    out.push(x);
  }
  return out;
}

const hasAny = (a: number[]): boolean => a.some((x) => x !== 0);

function infoRows(ability: Ability, input: ViewInput): ViewRow[] {
  const { ctx } = input;
  const rows: ViewRow[] = [];
  const add = (key: string, label: string, parts: ViewPart[]) => rows.push({ key, label, parts, group: 'info' });
  const arrRow = (key: string, label: string, arr: ReadonlyArray<number> | undefined, unit: string) => {
    if (noRank || !arr || arr.length === 0 || !hasAny([...arr])) return;
    add(key, label, [part(input.rank === undefined ? fmtRanks(arr, unit) : `${fmtNum(pickRank(arr, input.rank)!)}${unit}`)]);
  };

  const noRank = input.rank !== undefined && input.rank < 1;
  const c = ability.cost;
  if (!noRank && c && c.values.length > 0 && hasAny(c.values) && c.resource !== 'none') {
    const unit = c.healthBasis ? `% ${c.healthBasis} HP` : ` ${c.resourceName || c.resource}`;
    const suffix = c.perSecond ? ' per second' : '';
    const v = input.rank === undefined ? fmtRanks(c.values) : fmtNum(pickRank(c.values, input.rank)!);
    add('cost', c.perSecond ? 'Cost per second' : 'Cost', [part(`${v}${unit}${suffix}`, c.perSecond ? { title: 'Toggle: the cost is paid every second.' } : undefined)]);
  }

  const cdRows = perRank(ability, input, (r) => abilityCooldown(ability, r, ctx));
  if (cdRows !== null) {
    const parts: ViewPart[] = [];
    if (Array.isArray(cdRows)) {
      parts.push(part(fmtRanks(cdRows, ' s')));
    } else {
      const raw = ability.cooldown.length ? pickRank(ability.cooldown, input.rank!) : undefined;
      parts.push(part(`${fmtNum(cdRows)} s`));
      if (raw !== undefined && Math.abs(raw - cdRows) > 1e-9) parts.push(muted(`(base ${fmtNum(raw)} s)`));
    }
    if (ability.cooldownIgnoresHaste) parts.push(muted('(not affected by ability haste)'));
    add('cooldown', 'Cooldown', parts);
  }

  const ch = ability.charges;
  if (!noRank && ch && ch.max.length > 0) {
    const rech = perRank(ability, input, (r) => effectiveCooldown(ability, r, ctx)?.recharge ?? null);
    const parts: ViewPart[] = [part(input.rank === undefined ? fmtRanks(ch.max) : fmtNum(pickRank(ch.max, input.rank)!), { title: 'Maximum charges' })];
    if (rech !== null) parts.push(part(`recharge ${Array.isArray(rech) ? fmtRanks(rech, ' s') : `${fmtNum(rech)} s`}`));
    add('charges', 'Charges', parts);
  }

  if (ability.castTime && ability.castTime > 0) add('castTime', 'Cast time', [part(`${fmtNum(ability.castTime)} s`)]);
  if (ability.channelDuration && ability.channelDuration > 0) add('channel', 'Channel', [part(`${fmtNum(ability.channelDuration)} s`)]);
  arrRow('range', 'Range', ability.range, '');
  arrRow('radius', 'Radius', ability.radius, '');
  if (ability.coneDistance) add('cone', 'Cone', [part(`${fmtNum(ability.coneDistance)}${ability.coneAngle ? `, ${fmtNum(ability.coneAngle)} degrees` : ''}`)]);
  if (ability.width) add('width', 'Width', [part(fmtNum(ability.width))]);
  if (ability.missileSpeed) add('missile', 'Projectile speed', [part(fmtNum(ability.missileSpeed))]);
  if (ability.isToggle) add('toggle', 'Toggle', [muted('can be switched on and off')]);
  return rows;
}

function flagRows(ability: Ability): ViewRow[] {
  const rows: ViewRow[] = [];
  if (ability.empoweredAttack) rows.push({ key: 'empowered', label: 'Attacks', group: 'info', parts: [part('empowers / applies on the next or every attack')] });
  if (ability.canCrit) rows.push({ key: 'crit', label: 'Critical strike', group: 'info', parts: [part('can critically strike')] });
  return rows;
}

function summaryRows(ability: Ability, input: ViewInput): ViewRow[] {
  const { ctx, rank } = input;
  const rows: ViewRow[] = [];
  const cast = castDamageValues(ability);
  if (cast.length === 0) return rows;
  const add = (key: string, label: string, parts: ViewPart[]) => rows.push({ key, label, parts, group: 'summary' });
  const needsTargetNote = (): ViewPart => muted('(without the target health part)', 'Some damage uses the target health: shown with 0 of it unless a target is given.');

  if (rank === undefined) {
    const totals: number[] = [];
    let needsTarget = false;
    for (let r = 1; r <= Math.max(1, ability.maxRank); r++) {
      const d = abilityDamage(ability, r, ctx);
      totals.push(d.total);
      needsTarget = needsTarget || d.needsTarget;
    }
    if (!hasAny(totals)) return rows;
    add('total', 'Damage per cast', [part(fmtRanks(totals)), ...(needsTarget ? [needsTargetNote()] : [])]);
    const dps = perRank(ability, input, (r) => abilityDps(ability, r, ctx)?.dps ?? null);
    if (Array.isArray(dps) && hasAny(dps)) add('dps', 'DPS (cast on cooldown)', [part(fmtRanks(dps.map((x) => Math.round(x * 10) / 10))), muted('at base stats, no items')]);
    const act = perRank(ability, input, (r) => abilityActiveDps(ability, r, ctx)?.dps ?? null);
    if (Array.isArray(act) && hasAny(act)) add('activeDps', 'DPS while active', [part(fmtRanks(act.map((x) => Math.round(x * 10) / 10)))]);
    return rows;
  }

  const d = abilityDamage(ability, rank, ctx);
  const parts: ViewPart[] = [part(fmtNum(d.total))];
  if (ctx.target) {
    if (Math.abs(d.totalAfterResist - d.total) > 1e-9) parts.push(part(`-> ${fmtNum(d.totalAfterResist)} after resistances`, { tone: 'muted' }));
    if (d.hasUnknownType) parts.push(muted('(some parts have an unknown or mixed type and are not reduced)'));
  }
  if (d.needsTarget) parts.push(needsTargetNote());
  add('total', 'Damage per cast', parts);
  const dps = abilityDps(ability, rank, ctx);
  if (dps) {
    const p: ViewPart[] = [part(fmtNum(dps.dps))];
    if (ctx.target && Math.abs(dps.dpsAfterResist - dps.dps) > 1e-9) p.push(part(`-> ${fmtNum(dps.dpsAfterResist)} after resistances`, { tone: 'muted' }));
    p.push(muted(dps.cooldown.limitedByCharges ? `(every ${fmtNum(dps.cooldown.seconds)} s, limited by charge recharge)` : `(every ${fmtNum(dps.cooldown.seconds)} s)`));
    add('dps', 'DPS (cast on cooldown)', p);
  }
  const act = abilityActiveDps(ability, rank, ctx);
  if (act) {
    const p: ViewPart[] = [part(fmtNum(act.dps))];
    if (ctx.target && Math.abs(act.dpsAfterResist - act.dps) > 1e-9) p.push(part(`-> ${fmtNum(act.dpsAfterResist)} after resistances`, { tone: 'muted' }));
    p.push(muted(`(over ${fmtNum(act.seconds)} s)`));
    add('activeDps', 'DPS while active', p);
  }
  return rows;
}

/** All rows of one ability (facts, values, flags, totals). */
export function abilityRows(ability: Ability, input: ViewInput): ViewRow[] {
  const inp: ViewInput = ability.slot === 'P' && input.rank !== undefined ? { ...input, rank: 1 } : input;
  return [...infoRows(ability, inp), ...valueRows(ability, ability.values, inp), ...flagRows(ability), ...summaryRows(ability, inp)];
}

/** Aphelios: the weapon's auto attack (shown above the weapon's Q). */
export function weaponAttackRows(ability: Ability, input: ViewInput): ViewRow[] {
  const w = ability.weaponAttack;
  if (!w) return [];
  const rows: ViewRow[] = [];
  if (w.range) rows.push({ key: 'w-range', label: 'Attack range', group: 'info', parts: [part(fmtNum(w.range))] });
  return [...rows, ...valueRows(ability, w.values, input)];
}

// ---------------------------------------------------------------------------
// Description, grouping, ranks, contexts
// ---------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Tooltip -> plain text: tags removed, `{{ placeholders }}` shown as [Value name]. */
export function abilityDescription(ability: Pick<Ability, 'tooltip' | 'values'>): string {
  const byId = new Map(ability.values.map((v) => [v.id, v.name]));
  return ability.tooltip
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\{\{\s*([^}]*?)\s*\}\}/g, (_m, raw: string) => {
      const name = byId.get(parseTokenName(raw).name);
      return name ? `[${name}]` : '[?]';
    })
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? e)
    .replace(/\s+/g, ' ')
    .trim();
}

export const SLOT_ORDER: AbilitySlot[] = ['P', 'Q', 'W', 'E', 'R'];
export const SLOT_NAME: Record<AbilitySlot, string> = { P: 'Passive', Q: 'Q', W: 'W', E: 'E', R: 'R (ultimate)' };

export function groupBySlot(abilities: ReadonlyArray<Ability>): Array<{ slot: AbilitySlot; abilities: Ability[] }> {
  return SLOT_ORDER.map((slot) => ({ slot, abilities: abilities.filter((a) => a.slot === slot) })).filter((g) => g.abilities.length > 0);
}

export type RankedSlot = Exclude<AbilitySlot, 'P'>;
export const RANKED_SLOTS: RankedSlot[] = ['Q', 'W', 'E', 'R'];

/** Highest max rank among the abilities (forms) of each ranked slot that exists. */
export function slotMaxRanks(abilities: ReadonlyArray<Ability>): Partial<Record<RankedSlot, number>> {
  const out: Partial<Record<RankedSlot, number>> = {};
  for (const a of abilities) {
    if (a.slot === 'P') continue;
    out[a.slot] = Math.max(out[a.slot] ?? 0, a.maxRank);
  }
  return out;
}

/** Rank 1 for every ranked slot. */
export const defaultRanks = (level = 18): Record<RankedSlot, number> => ({ Q: level >= 1 ? 1 : 0, W: level >= 2 ? 1 : 0, E: level >= 3 ? 1 : 0, R: level >= 6 ? 1 : 0 });

/** Target inputs from the UI numbers (current HP is a percent 0..100) to the engine's fractions, clamped to 0..1. */
export function toTargetInputs(t: { armor: number; magicResist: number; maxHp: number; currentHpPercent: number }): TargetInputs {
  return { armor: t.armor, magicResist: t.magicResist, maxHp: t.maxHp, currentHpPercent: Math.min(1, Math.max(0, t.currentHpPercent / 100)) };
}

/** Context for the Champions page: the champion at a level without items. */
export function championAbilityContext(champion: Champion, level: number): AbilityContext {
  const base = championStatsAtLevel(champion, level);
  return { base, total: base, level, attackSpeed: attackSpeed(champion.stats.base.attackSpeed, base.bonusAttackSpeed, ATTACK_SPEED_CAP, attackSpeedRatioOf(champion)) };
}
