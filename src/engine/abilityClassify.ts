/**
 * Turns one resolved ability number (expression + the tooltip words around it) into an `AbilityValue`
 * with kind, damage type, CC type, buff stat, role, percent flag (heuristics, see features/abilities.md).
 * Pure.
 */
import type { AbilityValue, CcType, DamageType, StatKey, ValueExpr, ValueRole } from '../types';
import { containsStat, containsUnparsed, firstUnparsed, prodExpr, type Json } from './abilityFormula';
import type { TooltipToken } from './abilityTooltip';

export interface ClassifyInput {
  id: string;
  /** Raw calculation (for `DamageType`, `mDisplayAsPercent`, `tooltipOnly`), absent for plain data values. */
  calc?: Json;
  expr: ValueExpr;
  /** All occurrences in the tooltip (empty for values without text). */
  tokens: TooltipToken[];
}

const CC_WORDS: Array<[RegExp, CcType]> = [
  [/stun/, 'stun'],
  [/root|snare|immobili[sz]/, 'root'],
  [/knock(s|ing|ed)?\s?up|airborne|launch|lifts?\b/, 'knockup'],
  [/knock(s|ing|ed)?\s?(back|aside)|push|thrown|throws?\b/, 'knockback'],
  [/pull|drag/, 'pull'],
  [/charm/, 'charm'],
  [/fear|terrif|flee/, 'fear'],
  [/taunt/, 'taunt'],
  [/silenc/, 'silence'],
  [/suppress/, 'suppression'],
  [/sleep|drows/, 'sleep'],
  [/blind/, 'blind'],
  [/polymorph/, 'polymorph'],
  [/ground(ed|ing)?\b/, 'grounded'],
  [/stasis/, 'stasis'],
  [/nearsight/, 'nearsight'],
  [/disarm/, 'disarm'],
  [/cripple/, 'cripple'],
  [/slow/, 'slow'],
];

/** The CC word closest before the end of `text`. */
export function findCcType(text: string): CcType | null {
  const lower = text.toLowerCase();
  let best: { type: CcType; at: number } | null = null;
  for (const [re, type] of CC_WORDS) {
    const g = new RegExp(re.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = g.exec(lower))) {
      if (!best || m.index > best.at) best = { type, at: m.index };
      if (m[0].length === 0) g.lastIndex++;
    }
  }
  return best ? best.type : null;
}

const humanize = (id: string): string =>
  id
    .replace(/\.\d+$/, '')
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b([a-z])/g, (c) => c.toUpperCase());

const DAMAGE_TAGS: Record<string, DamageType> = { magicDamage: 'magic', physicalDamage: 'physical', trueDamage: 'true' };
const CALC_DAMAGE_TYPE: Record<number, DamageType> = { 0: 'physical', 1: 'magic', 2: 'true' };

/** Damage type guessed from the stats a formula scales with. */
function inferDamageType(expr: ValueExpr): DamageType | undefined {
  let ap = false;
  let ad = false;
  const walk = (e: ValueExpr) => {
    if (e.t === 'stat') {
      if (e.stat === 'abilityPower') ap = true;
      else if (e.stat.toLowerCase().includes('attackdamage') || e.stat === 'critChance' || e.stat === 'lethality') ad = true;
    } else if (e.t === 'sum' || e.t === 'prod') e.args.forEach(walk);
    else if (e.t === 'clamp') walk(e.arg);
  };
  walk(expr);
  if (ap && !ad) return 'magic';
  if (ad && !ap) return 'physical';
  return undefined;
}

function damageRole(id: string): ValueRole | undefined {
  const n = id.toLowerCase();
  if (/maxtotal|totalmax/.test(n)) return 'maxTotal';
  if (/perstack/.test(n) && !/max/.test(n)) return 'perStack';
  if (/persec|dps|^dot|persecond/.test(n)) return 'perSecond';
  if (/pertick|tick/.test(n)) return 'perTick';
  if (/cap\b|cap$|capped|limit/.test(n)) return 'cap';
  if (/(^|[^a-z])min(imum)?|^min/.test(n) && !/minion|mini/.test(n)) return 'min';
  if (/(^|[a-z])max(imum)?(?!hp|health)/.test(n) && !/maxhealth|maxhp|maxammo|maxstack/.test(n)) return 'max';
  if (/empower|enhanced|evolved|^emp/.test(n)) return 'empowered';
  if (/perhit|per_hit|single|each|bolt|dagger|shot|bullet|missile|swing|strike/.test(n)) return 'perHit';
  if (/second(ary)?|subsequent|splash|secondaryhit/.test(n)) return 'secondary';
  if (/bonus|extra|additional/.test(n)) return 'bonus';
  if (/total|full/.test(n)) return 'total';
  return undefined;
}

/** Words directly before the number that make it a slow / reduction ("Slowing by", "reducing ... by"), not "gains". */
const SLOW_BEFORE = /(slow(s|ed|ing)?|reduc\w*|decreas\w*)\s+(\w+\s+){0,2}(by|to|of)?\s*$/;
const SHED_VERB = /(reduc\w*|shred\w*|lower\w*|steal\w*|remov\w*|los(?:e|es|ing)|destroy\w*|decreas\w*)/;
const DEBUFF_BEFORE = /(reduc\w*|shred\w*|lower\w*|steal\w*|remov\w*|los(?:e|es|ing)|destroy\w*|decreas\w*)\s+(the\s+)?(enemy'?s?\s+|their\s+|target'?s?\s+)?(bonus\s+)?(armor|magic resist(ance)?)(\s+and\s+(armor|magic resist(ance)?))?\s*(by|of)?\s*$/;
const FLAT_STAT_KEYS = new Set<StatKey>(['armor', 'magicResist', 'hp', 'attackDamage', 'abilityPower', 'moveSpeed', 'lethality', 'magicPenFlat', 'mana']);
const NOT_HEAL_SHIELD_NAME = /(cooldown|cd|ratio|percent|mod|dur|pct|amp|reduction|vamp|steal)/;

const HP_AFTER = /^\s*%?\s*(?:of\s+)?(?:the\s+|their\s+|target'?s?\s+|enemy'?s?\s+|his\s+|her\s+)*(maximum|max|current|missing|bonus)\s+health/i;

function afterIsPercent(t: TooltipToken): boolean {
  return /^\s*%/.test(t.after);
}

export function classifyValue(input: ClassifyInput): AbilityValue {
  const { id, calc, tokens } = input;
  let expr = input.expr;
  // Best occurrence: the first with a meaningful tag, else the first.
  const occ: TooltipToken | undefined = tokens.find((t) => t.tag) ?? tokens[0];
  const name = humanize(id);
  const lowerId = id.toLowerCase();
  const before = (occ?.before ?? '').toLowerCase();
  const after = (occ?.after ?? '').toLowerCase();
  const tag = occ?.tag ?? null;

  const out: AbilityValue = { id, name, kind: 'other', expr };
  if (occ) out.context = `${occ.before} # ${occ.after}`.replace(/\s+/g, ' ').trim();
  if (calc?.tooltipOnly === true) out.tooltipOnly = true;

  // --- percent handling -------------------------------------------------
  let percent = calc?.mDisplayAsPercent === true;
  if (occ && occ.mult !== undefined && Math.abs(occ.mult) === 100) {
    percent = true;
    if (occ.mult < 0) expr = prodExpr([{ t: 'num', v: -1 }, expr]);
  } else if (occ && occ.mult === undefined && afterIsPercent(occ) && !containsStat(expr)) {
    // The tooltip prints a whole-number percent ("20%"): keep our value as a fraction.
    percent = true;
    expr = prodExpr([{ t: 'num', v: 0.01 }, expr]);
  } else if (occ && occ.mult === undefined && afterIsPercent(occ)) {
    percent = true;
  }
  if (percent) out.percent = true;

  // --- % health of someone --------------------------------------------------
  const hp = occ ? HP_AFTER.exec(occ.after) : null;
  let hpHandled = false;
  if (hp && percent) {
    const word = hp[1]!.toLowerCase();
    const selfKind = tag === 'healing' || tag === 'shield';
    if (word === 'bonus') expr = prodExpr([expr, { t: 'stat', stat: 'bonusHp' }]);
    else if (selfKind && word.startsWith('max')) expr = prodExpr([expr, { t: 'stat', stat: 'maxHp' }]);
    else {
      const basis = word.startsWith('max') ? 'max' : word === 'current' ? 'current' : 'missing';
      expr = prodExpr([expr, { t: 'targetHp', basis }]);
      if (selfKind) out.note = 'Uses the health inputs of the target box for the caster.';
    }
    hpHandled = true;
  }
  out.expr = expr;

  // --- damage type ------------------------------------------------------------
  const setDamage = (): void => {
    out.kind = 'damage';
    const fromCalc = typeof calc?.DamageType === 'number' ? CALC_DAMAGE_TYPE[calc.DamageType as number] : undefined;
    if (fromCalc) { out.damageType = fromCalc; out.damageTypeSource = 'data'; }
    else if (tag && DAMAGE_TAGS[tag]) { out.damageType = DAMAGE_TAGS[tag]; out.damageTypeSource = 'tooltip'; }
    else {
      const inf = inferDamageType(expr);
      if (inf) { out.damageType = inf; out.damageTypeSource = 'inferred'; }
    }
    const role = damageRole(id);
    if (role) out.role = role;
  };

  const ccNear = findCcType(before.slice(-60));
  const secondsAfter = /^\s*(seconds?|s\b)/.test(after);

  // --- the classification ladder --------------------------------------------------
  const nameCc = /(stun|root|snare|knockup|knockback|charm|fear|taunt|silence|suppress|sleep|blind|polymorph|ground|disarm|cripple|airborne)/.exec(lowerId);
  const looksDuration = /(duration|^dur$|time|seconds)/.test(lowerId) || secondsAfter;
  const minionMonster = /^\s*%?\s*(damage\s+)?(against|to|on|vs\.?)\s+(minions|monsters|non-champions)/.exec(after);

  if (/execut/.test(lowerId) && !/(damage|dmg|cooldown|refund|heal)/.test(lowerId) && (percent || /thresh|health|percent/.test(lowerId))) {
    out.kind = 'execute';
  } else if (/minion/.test(lowerId) && /(mod|mult|percent|reduc|ratio|dmg|damage|penalty|bonus)/.test(lowerId) && !/(hits|count|kill)/.test(lowerId) || (minionMonster && /minion/.test(minionMonster[2]!))) {
    out.kind = 'minionModifier';
    if (/cap|max/.test(lowerId)) out.role = 'cap';
  } else if (/monster/.test(lowerId) && /(mod|mult|percent|cap|max|dmg|damage|bonus)/.test(lowerId) || (minionMonster && /monster/.test(minionMonster[2]!))
    || (/limited to/.test(before) && /monsters?/.test(after))) {
    out.kind = 'monsterModifier';
    if (/cap|max|limit/.test(lowerId) || /limited/.test(before)) out.role = 'cap';
  } else if (percent && /^\s*%?\s*(of\s+)?reduced\s+damage/.test(after)) {
    out.kind = 'damageReduction';
  } else if (tag && DAMAGE_TAGS[tag]) {
    setDamage();
  } else if (typeof calc?.DamageType === 'number') {
    setDamage();
  } else if (tag === 'healing') {
    out.kind = 'heal';
    out.target = /ally|allies|target/.test(before) && !/self/.test(before) ? 'ally' : 'self';
  } else if (tag === 'shield') {
    out.kind = 'shield';
    out.target = /ally|allies|target/.test(before) ? 'ally' : 'self';
  } else if (/(immun|untarget|invuln|invulner)/.test(lowerId) || (looksDuration && /(immune|untargetable|invulnerable|invulnerability)/.test(before))) {
    out.kind = 'immunity';
    out.seconds = true;
  } else if (/recast/.test(lowerId) && looksDuration) {
    out.kind = 'recastWindow';
    out.seconds = true;
  } else if (percent && DEBUFF_BEFORE.test(before)) {
    out.kind = 'debuff';
    out.target = 'enemy';
    out.buffStat = /armor/.test(before.slice(-40)) && !/magic resist/.test(before.slice(-40)) ? 'armor' : 'magicResist';
  } else if (looksDuration && (ccNear || nameCc) && !/(move(ment)? speed|attack speed)\s+for\s*$/.test(before) && !(ccNear === 'slow' && !secondsAfter && !/slow/.test(lowerId)) && !/(shield|buff|haste|boost)dur/.test(lowerId)) {
    out.kind = 'cc';
    out.ccType = ccNear ?? (findCcType(lowerId) ?? 'other');
    out.seconds = true;
  } else if (looksDuration) {
    out.kind = 'duration';
    out.seconds = true;
  } else if ((/slow/.test(lowerId) && percent && !/(dur|time|cap|refund)/.test(lowerId)) || (percent && SLOW_BEFORE.test(before) && /slow/.test(before.slice(-50)) && tag !== 'speed' && !/(refund|mult)/.test(lowerId))) {
    out.kind = 'slow';
    out.ccType = 'slow';
  } else if ((percent && (/(reduc\w*|less|decreas\w*|mitigat\w*)\s+(the\s+)?(\w+\s+){0,2}damage/.test(before.slice(-50)) || /^\s*%?\s*(less\s+)?(incoming\s+)?(\w+\s+)?damage\s+(taken\s+)?(reduction|is reduced)/.test(after))) || (/(damagereduction|reduction|damageresist|drpercent)/.test(lowerId) && percent) || /^damagereduction/.test(lowerId)) {
    out.kind = 'damageReduction';
  } else if (tag === 'speed' || tag === 'attackSpeed') {
    const slowing = SLOW_BEFORE.test(before);
    if (slowing && tag === 'speed') { out.kind = 'slow'; out.ccType = 'slow'; }
    else {
      out.kind = 'buff';
      out.target = /ally|allies|target/.test(before) ? 'ally' : 'self';
      const stat: StatKey = tag === 'attackSpeed' ? 'bonusAttackSpeed' : percent ? 'moveSpeedPercent' : 'moveSpeed';
      out.buffStat = stat;
    }
  } else if (tag && /^scale/.test(tag) && (/current\s*:\s*$/.test(before) || /^\s*\//.test(after))) {
    // "Current: X/Y Ability Power": a progress display, not a stat grant.
    out.kind = 'other';
  } else if (tag && /^scale(AD|AP|Armor|MR|Health)$/.test(tag) || tag === 'lifeSteal' || tag === 'omnivamp' || tag === 'armorPen' || tag === 'magicPen') {
    const shred = SHED_VERB.test(before.slice(-60));
    const stat: StatKey | undefined =
      tag === 'scaleAD' ? 'attackDamage' : tag === 'scaleAP' ? 'abilityPower' : tag === 'scaleArmor' ? 'armor' : tag === 'scaleMR' ? 'magicResist'
        : tag === 'scaleHealth' ? 'hp' : tag === 'lifeSteal' ? 'lifeSteal' : tag === 'omnivamp' ? 'omnivamp'
          : tag === 'armorPen' ? (percent ? 'armorPenPercent' : 'lethality') : tag === 'magicPen' ? (percent ? 'magicPenPercent' : 'magicPenFlat') : undefined;
    out.kind = shred ? 'debuff' : 'buff';
    out.target = shred ? 'enemy' : /ally|allies|target/.test(before) ? 'ally' : 'self';
    if (stat) out.buffStat = stat;
  } else if (tag === 'scaleMana' && /(restor|refund|gain|return)/.test(before)) {
    out.kind = 'resourceRefund';
  } else if (/cdrefund|cooldownrefund|cdreduction/.test(lowerId) || (/refund|reduc/.test(before.slice(-30)) && /cooldown/.test(before + after) && percent)) {
    out.kind = 'cooldownRefund';
  } else if (/(manarefund|energyrefund|resourcerefund)/.test(lowerId)) {
    out.kind = 'resourceRefund';
  } else if (tag === 'OnHit') {
    out.kind = 'onHit';
    const inf = inferDamageType(expr);
    if (inf) { out.damageType = inf; out.damageTypeSource = 'inferred'; }
  } else if (/(hits|ticks|strikes|shots|bolts|stacks|charges|bullets|projectiles|daggers|targets|attacks|mines|traps|jumps|bounces|count)$/.test(lowerId) ||
    /^\s*(hits|times|charges|stacks|ticks|shots|attacks|traps|targets|projectiles)\b/.test(after)) {
    out.kind = 'count';
  } else if (/(radius|width|^aoe)/.test(lowerId) && !/(damage|mod)/.test(lowerId)) {
    out.kind = 'radius';
  } else if (/range$|^range|distance$/.test(lowerId) && !/(damage|mod|bonus)/.test(lowerId)) {
    out.kind = 'range';
  } else if (/(damage|dmg)/.test(lowerId) && (containsStat(expr) || !containsUnparsed(expr)) && !/(mod|ratio|reduction|mult|percent|cap)$/.test(lowerId)) {
    setDamage();
  } else if (/heal/.test(lowerId) && !NOT_HEAL_SHIELD_NAME.test(lowerId)) {
    out.kind = 'heal';
  } else if (/shield/.test(lowerId) && !NOT_HEAL_SHIELD_NAME.test(lowerId)) {
    out.kind = 'shield';
  }

  // %-health damage (Rumble Q "plus 3% max Health") keeps the damage kind from the tag; plain %-health values without a tag are damage.
  if (hpHandled && out.kind === 'other') setDamage();

  // Percent modifiers of other damage (Garen E bonus, Darius R per stack, Zed R amp, ...): never summed as flat damage.
  const hasTarget = (e: ValueExpr): boolean => e.t === 'targetHp' || ((e.t === 'sum' || e.t === 'prod') && e.args.some(hasTarget)) || (e.t === 'clamp' && hasTarget(e.arg));
  if (out.kind === 'damage' && out.role !== 'perStack' && !containsStat(expr) && !hasTarget(expr) && (percent || /(amp|percent|perc|mult|ratio|mod|falloff|stored)/.test(lowerId))) {
    out.role = 'amp';
  }
  // The attack damage the weapon / ability attacks with is not ability damage (Aphelios `attackdamage`).
  if (out.kind === 'damage' && lowerId === 'attackdamage') out.role = 'secondary';
  // Lifesteal-like percent values are not healing that heal & shield power applies to.
  if ((out.kind === 'heal' || out.kind === 'shield') && percent && !hpHandled && !containsStat(expr) && /(steal|vamp|ratio)/.test(lowerId)) out.kind = 'other';
  // A percent value cannot be added to a flat stat.
  if (out.kind === 'buff' && out.buffStat && percent && FLAT_STAT_KEYS.has(out.buffStat)) delete out.buffStat;

  // Name of the kind-less duration of the damage ("over {{ x }} seconds") is linked by the builder.

  if (containsUnparsed(expr)) {
    const bad = firstUnparsed(expr);
    out.unparsed = true;
    out.raw = bad?.raw;
    out.note = bad?.why;
  }
  return out;
}
