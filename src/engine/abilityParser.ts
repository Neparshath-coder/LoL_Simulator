/**
 * Data Dragon champion detail + Community Dragon champion bin -> `ChampionAbilities` (pure).
 *
 * Index conventions (verified against Data Dragon `cooldown` / `cost` / `range` arrays and `effect` arrays of all champions):
 *   `DataValues[].values`, `mEffectAmount[].value`, `mMaxAmmo`, `mAmmoRechargeTime`, `cooldownTime`, `castRange`, `castRadius`
 *       -> 7 entries, index 0 = rank 0 (unused), index 1..5 = rank 1..5 (R: 1..3)
 *   `mana` -> 6 entries, index 0 = rank 1
 *   ByCharLevelFormula `values` -> index = champion level (index 0 = level 0)
 */
import type {
  Ability, AbilityCharges, AbilityCost, AbilityIcon, AbilitySlot, AbilityValue, ChampionAbilities, ResourceType, ValueExpr,
} from '../types';
import { parseRootStatOverrides } from './champion';
import { classifyValue } from './abilityClassify';
import {
  calcExpr, containsUnparsed, dataValueExpr, findCalculation, findCaseInsensitive, findDataValue, rankSeries, type FormulaScope, type Json,
} from './abilityFormula';
import { keywordLabels, leadingFormLabel, parseTooltip, type TooltipToken } from './abilityTooltip';

/** Bump when the parser output changes (part of the data cache key). */
export const PARSER_VERSION = 6;

/** Durations of effects that are not a damage window (slows, attack speed, vision, leashes, growth, buffs, tooltip copies). */
const NON_DAMAGE_DURATION = /(slow|^as|[a-z]asduration|attackspeed|vision|stun|fear|leash|tether|tooltip|(?<!de)buff|onhit|growth)/;

export interface AbilityParserInput {
  championId: string;
  version: string;
  patchFolder: string;
  /** `data[championId]` of Data Dragon `champion/{Id}.json`. */
  dd: Json;
  /** Whole Community Dragon `{id}.bin.json`. */
  cd: Json;
}

const SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];
const DEFAULT_MAX_RANK: Record<AbilitySlot, number> = { P: 1, Q: 5, W: 5, E: 5, R: 3 };

/** Object names that are helper spells (missiles, buffs, markers, ...) and never an ability of their own. */
const HELPER_NAME = /(Missile|Mis|Dummy|VO|VisualOnly|Visual|Buffer|Cancel|Slow|Debuff|Buff|Marker|Helper|Manager|Attack|Tooltip|Blocker|Enabler|Sound|Extra|Tracker|Vision|Revealer|Detector|Timer|Check|Passive|URF|Summoner|Audio|Handler|Guide|EMPTY|Fake|NoClick|Removal)(?![a-z])/;

export function resourceFromName(name: string): ResourceType {
  const n = name.trim().toLowerCase();
  if (n === 'mana') return 'mana';
  if (n === 'energy') return 'energy';
  if (n === 'none' || n === '') return 'none';
  if (n === 'health') return 'health';
  if (n === 'fury') return 'fury';
  if (n === 'heat') return 'heat';
  return 'other';
}

const humanize = (s: string): string =>
  s.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').trim();

function objectName(path: string): string {
  return path.split('/').pop() ?? path;
}

function stripChampion(name: string, championId: string): string {
  const stripped = name.startsWith(championId) && name.length > championId.length ? name.slice(championId.length) : name;
  return stripped.replace(/Ability$/, '');
}

/** Index of the Community Dragon file: spell objects by path and lower-case name, character record, ability objects. */
interface SpellIndex {
  spells: Map<string, Json>;
  byName: Map<string, string[]>;
  root: Json;
  aoByPath: Map<string, Json>;
}

function indexFile(cd: Json): SpellIndex {
  const spells = new Map<string, Json>();
  const byName = new Map<string, string[]>();
  let root: Json = null;
  const aoByPath = new Map<string, Json>();
  for (const [path, obj] of Object.entries(cd as Record<string, Json>)) {
    if (/\/CharacterRecords\/Root$/i.test(path)) root = obj;
    if (obj?.__type === 'AbilityObject') aoByPath.set(path, obj);
    if (obj?.mSpell) {
      spells.set(path, obj);
      const key = objectName(path).toLowerCase();
      byName.set(key, [...(byName.get(key) ?? []), path]);
    }
  }
  return { spells, byName, root, aoByPath };
}

function lowerIconPath(spell: Json): string | undefined {
  const icon = (spell?.mImgIconName as string[] | undefined)?.[0];
  if (!icon) return undefined;
  return icon.toLowerCase().replace(/\.dds$/, '.png');
}

function iconFile(spell: Json): string | undefined {
  return lowerIconPath(spell)?.split('/').pop();
}

function slice7(raw: unknown, maxRank: number): number[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.some((v) => typeof v !== 'number')) return undefined;
  const expr = rankSeries(raw, maxRank);
  return expr.t === 'series' ? expr.v : undefined;
}

// ---------------------------------------------------------------------------
// Values of one ability
// ---------------------------------------------------------------------------

interface BuildContext {
  championId: string;
  scopeSpells: Json[];
  maxRank: number;
  ddSpell: Json | null;
}

function resolveToken(token: TooltipToken, ctx: BuildContext, idx: SpellIndex): { expr: ValueExpr; calc?: Json } {
  const scope: FormulaScope = { spells: ctx.scopeSpells, rankCount: ctx.maxRank };
  // `spell.x:name` prefix: search that spell first.
  if (token.spell) {
    const paths = idx.byName.get(token.spell) ?? [];
    const first = paths.map((p) => idx.spells.get(p)?.mSpell).filter(Boolean);
    if (first.length) scope.spells = [...first, ...ctx.scopeSpells];
  }
  const name = token.name;
  const found = findCalculation(scope, name);
  let expr: ValueExpr;
  let calc: Json | undefined;
  if (found) {
    calc = found.calc;
    expr = calcExpr(scope, name);
  } else if (findDataValue(scope, name)) {
    expr = dataValueExpr(scope, name);
  } else if (name === 'ammorechargetime' || name === 'maxammo') {
    const raw = ctx.scopeSpells[0]?.[name === 'maxammo' ? 'mMaxAmmo' : 'mAmmoRechargeTime'];
    expr = rankSeries(raw, ctx.maxRank);
  } else if (/^effect\d+amount$/.test(name)) {
    const amount = ctx.scopeSpells[0]?.mEffectAmount?.[Number(name.slice(6, -6)) - 1];
    expr = amount?.value ? rankSeries(amount.value, ctx.maxRank) : { t: 'unparsed', why: `missing effect value ${name}` };
  } else if (/^e\d+$/.test(name) && ctx.ddSpell?.effect) {
    const arr = ctx.ddSpell.effect[Number(name.slice(1))] as number[] | null | undefined;
    expr = arr && arr.some((v) => v !== 0) ? { t: 'series', by: 'rank', v: dedupe(arr.slice(0, ctx.maxRank)) } : { t: 'unparsed', why: `Data Dragon effect ${name} is empty` };
  } else {
    expr = { t: 'unparsed', why: `unresolved tooltip value ${name}` };
  }
  if (token.index !== undefined && expr.t === 'series') {
    const at = expr.v[Math.min(token.index, expr.v.length - 1)] ?? 0;
    expr = { t: 'num', v: at };
  }
  return { expr, calc };
}

function dedupe(v: number[]): number[] {
  return v.length > 1 && v.every((x) => x === v[0]) ? [v[0]!] : v;
}

const NO_TOOLTIP_SKIP = /(radius|width|length|offset|angle|delay|hitbox|vision|windup|height|size|missile|unnamed|test|cherry|rectangle|visual|tickrate|sound|aggro|collision|aoe)/i;

function buildValues(tooltip: string, ctx: BuildContext, idx: SpellIndex, spell: Json): AbilityValue[] {
  const tokens = parseTooltip(tooltip);
  const byId = new Map<string, TooltipToken[]>();
  const order: string[] = [];
  for (const t of tokens) {
    const id = t.index !== undefined ? `${t.name}.${t.index}` : t.name;
    if (!byId.has(id)) { byId.set(id, []); order.push(id); }
    byId.get(id)!.push(t);
  }
  const values: AbilityValue[] = [];
  const scope: FormulaScope = { spells: ctx.scopeSpells, rankCount: ctx.maxRank };

  if (tokens.length > 0) {
    for (const id of order) {
      const occ = byId.get(id)!;
      const { expr, calc } = resolveToken(occ[0]!, ctx, idx);
      const v = classifyValue({ id, expr, calc, tokens: occ });
      if (occ[0]!.section === 'passive') v.passiveEffect = true;
      values.push(v);
    }
    // "damage ... over {{ duration }} seconds": link the damage value to its duration value.
    for (let i = 0; i < tokens.length - 1; i++) {
      const b = tokens[i + 1]!;
      const idB = b.index !== undefined ? `${b.name}.${b.index}` : b.name;
      if (!NON_DAMAGE_DURATION.test(idB) && /\bover\s+(the next\s+)?$/i.test(b.before) && /^\s*seconds?/i.test(b.after)) {
        // The damage before the duration and the damage values chained to it with "plus" share the window.
        let j = i;
        for (;;) {
          const tj = tokens[j]!;
          const idJ = tj.index !== undefined ? `${tj.name}.${tj.index}` : tj.name;
          const vj = values.find((v) => v.id === idJ);
          if (vj && vj.kind === 'damage' && !vj.overDuration) vj.overDuration = idB;
          if (j > 0 && /^\s*(plus|\+|and)\b/i.test(tokens[j - 1]!.after)) j--;
          else break;
        }
      }
    }
    // "Total over {{ duration }} seconds ...: {{ damage }}": the damage that follows the duration in the same sentence.
    tokens.forEach((t, k) => {
      if (!/\bover\s+(?:the next\s+)?#\s+seconds?/i.test(t.before)) return;
      const idK = t.index !== undefined ? `${t.name}.${t.index}` : t.name;
      const vk = values.find((v) => v.id === idK);
      if (!vk || vk.kind !== 'damage' || vk.overDuration) return;
      for (let j = k - 1; j >= 0; j--) {
        const tj = tokens[j]!;
        if (/\bover\s+(?:the next\s+)?$/i.test(tj.before) && /^\s*seconds?/i.test(tj.after)) {
          if (NON_DAMAGE_DURATION.test(tj.name)) break;
          vk.overDuration = tj.index !== undefined ? `${tj.name}.${tj.index}` : tj.name;
          break;
        }
      }
    });
    return values;
  }

  // Forms without tooltip text: every calculation plus the data values no calculation uses.
  const spellCalcs = (spell?.mSpellCalculations ?? {}) as Record<string, Json>;
  const referenced = new Set<string>();
  const collect = (o: Json) => {
    if (!o || typeof o !== 'object') return;
    if (typeof o.mDataValue === 'string') referenced.add(o.mDataValue.toLowerCase());
    for (const v of Object.values(o)) collect(v);
  };
  for (const [name, calc] of Object.entries(spellCalcs)) {
    collect(calc);
    values.push(classifyValue({ id: name.toLowerCase(), expr: calcExpr(scope, name), calc, tokens: [] }));
  }
  for (const dv of (spell?.DataValues ?? []) as Json[]) {
    const lower = String(dv.name).toLowerCase();
    if (referenced.has(lower) || NO_TOOLTIP_SKIP.test(lower)) continue;
    values.push(classifyValue({ id: lower, expr: dataValueExpr(scope, dv.name), tokens: [] }));
  }
  return values;
}

/**
 * Links total damage to the finite duration it is dealt over, and derives a total (per second x duration) for
 * abilities that only name damage per second. Toggles, passives and passive-part values are left alone.
 */
function linkWindows(ability: Ability): void {
  if (ability.slot === 'P' || ability.isToggle) return;
  const values = ability.values;
  const durations = values.filter((v) => v.kind === 'duration' && !v.passiveEffect && /duration$/.test(v.id) && !/(slow|shield|buff|haste|stun|root|cc|mark|linger|stack|recast|cooldown|decay|knock|silence)/.test(v.id) && !NON_DAMAGE_DURATION.test(v.id));
  if (durations.length === 0) return;
  const factors = (e: ValueExpr): ValueExpr[] => (e.t === 'prod' ? e.args.flatMap(factors) : [e]);
  const hasFactor = (e: ValueExpr, f: ValueExpr): boolean => factors(e).some((x) => JSON.stringify(x) === JSON.stringify(f));
  // Same clause: the duration placeholder follows the damage placeholder directly ("dealing X damage for Y seconds") with no
  // other effect word in between. Anything weaker (same sentence) links unrelated buffs / debuffs and is not used.
  const EFFECT_WORD = /(stun|slow|reduc|gain|mark|shred|armor|resist|attack speed|move|reveal|vision|root|silence|grant|heal|shield|blind|fear|leash|tether|on-hit|leav|trail)/i;
  const NON_DAMAGE_TEXT = /(attack speed|vision|stun|fear|leash|tether|on-hit|reveal|blind)/i;
  // "Attacks deal an additional X damage for N seconds" is an on-hit buff, not a damage window.
  const ON_HIT_TEXT = /\battacks?\s+(deal|apply|grant)/i;
  const toks = parseTooltip(ability.tooltip);
  const idOf = (t: { name: string; index?: number }): string => (t.index !== undefined ? `${t.name}.${t.index}` : t.name);
  // The text around a duration placeholder names a non-damage effect (attack speed, vision, ...): not a damage window.
  const durationTextHasEffect = (id: string): boolean => toks.some((t) => idOf(t) === id && NON_DAMAGE_TEXT.test(`${t.before} ${t.after}`));
  const clauseLinked = (damageId: string, durationId: string): boolean =>
    toks.some((a, i) => {
      const b = toks[i + 1];
      if (!b) return false;
      // "dealing X damage for Y seconds": the duration follows the damage.
      if (idOf(a) === damageId && idOf(b) === durationId) {
        const hash = b.before.lastIndexOf('#');
        if (hash < 0) return false; // the damage placeholder is not in the same sentence
        const between = b.before.slice(hash + 1);
        return /(for|over|during)\s*$/i.test(between) && !EFFECT_WORD.test(between) && !ON_HIT_TEXT.test(`${a.before} ${between}`) && /^\s*seconds?/i.test(b.after);
      }
      // "spins for Y seconds, dealing X damage" (Garen E): the duration comes first.
      if (idOf(a) === durationId && idOf(b) === damageId) {
        const hash = b.before.lastIndexOf('#');
        if (hash < 0) return false;
        const between = b.before.slice(hash + 1);
        // "verb for N seconds, dealing X": the words before "for" must not name another effect (Quinn Q: blinds for N seconds and dealing).
        return /^\s*seconds?,?\s*(and\s+)?(dealing|deals|that deals?)\s*$/i.test(between) && /^\s*seconds?/i.test(a.after) && /\w+\s+for\s*$/i.test(a.before) && !EFFECT_WORD.test(a.before.slice(-40));
      }
      return false;
    });

  // A total is linked to a duration only with evidence: the total multiplies by that duration, or the duration is in the same
  // clause right after it. (The "over N seconds" wording is linked when the tooltip is read.)
  for (const v of values) {
    if (v.kind !== 'damage' || v.role !== 'total' || v.overDuration || v.passiveEffect) continue;
    const d = durations.find((x) => hasFactor(v.expr, x.expr) || clauseLinked(v.id, x.id));
    if (d) v.overDuration = d.id;
  }
  const hasTotal = values.some((v) => v.kind === 'damage' && v.role === 'total');
  if (hasTotal) return;
  // Damage per second x the duration it runs for (same sentence, or a zone / trail / pool / channel style duration).
  const perSecond = values.filter((v) => v.kind === 'damage' && v.role === 'perSecond' && !v.passiveEffect && !v.unparsed);
  for (const ps of perSecond) {
    const duration = durations.find((x) => clauseLinked(ps.id, x.id) || (/(zone|trail|pool|channel|cloud|field|dot|burn)/.test(x.id) && !/growth/.test(x.id) && !durationTextHasEffect(x.id)));
    if (!duration) continue;
    const total: AbilityValue = {
      ...ps,
      id: `${ps.id}.total`,
      name: `${ps.name} (Total)`,
      expr: { t: 'prod', args: [ps.expr, duration.expr] },
      role: 'total',
      overDuration: duration.id,
      derived: true,
    };
    delete total.context;
    values.push(total);
  }
  ability.unparsedCount = values.filter((v) => v.unparsed || containsUnparsed(v.expr)).length;
}

// ---------------------------------------------------------------------------
// One ability
// ---------------------------------------------------------------------------

function buildCost(ddSpell: Json | null, spell: Json, maxRank: number, championResource: { type: ResourceType; name: string }): AbilityCost | null {
  const text = ddSpell ? `${ddSpell.resource ?? ''}` : '';
  const costType = ddSpell ? `${ddSpell.costType ?? ''}` : '';
  const joined = `${text} ${costType}`;
  if (/^\s*(no cost|passive)\s*$/i.test(text) || (text === '' && ddSpell)) return null;
  let values: number[] | undefined = ddSpell && Array.isArray(ddSpell.cost) ? dedupe((ddSpell.cost as number[]).slice(0, maxRank)) : undefined;
  if (!values || values.every((v) => v === 0)) {
    const cdMana = Array.isArray(spell?.mana) ? dedupe((spell.mana as number[]).slice(0, maxRank)) : undefined;
    if (cdMana && cdMana.some((v) => v > 0)) values = cdMana;
  }
  if (!values || values.every((v) => v === 0)) return null;
  const perSecond = /per second/i.test(joined) || /per sec/i.test(joined);
  let resource = championResource.type;
  let resourceName = championResource.name;
  let healthBasis: 'current' | 'max' | undefined;
  if (/%\s*(of\s*)?(current)\s*health/i.test(joined) || /current health/i.test(joined)) healthBasis = 'current';
  else if (/%\s*(of\s*)?(max(imum)?)\s*health/i.test(joined)) healthBasis = 'max';
  if (/\bhealth\b/i.test(joined) && !/\bmana\b/i.test(joined)) { resource = 'health'; resourceName = 'Health'; }
  else if (/\bmana\b/i.test(joined)) { resource = 'mana'; resourceName = 'Mana'; }
  else if (/\benergy\b/i.test(joined)) { resource = 'energy'; resourceName = 'Energy'; }
  else if (/\bheat\b/i.test(joined)) { resource = 'heat'; resourceName = 'Heat'; }
  else if (/\bfury\b/i.test(joined)) { resource = 'fury'; resourceName = 'Fury'; }
  const cost: AbilityCost = { values, resource, resourceName, perSecond };
  if (healthBasis) cost.healthBasis = healthBasis;
  if (text) cost.text = text;
  return cost;
}

function buildCharges(spell: Json, maxRank: number): AbilityCharges | undefined {
  const max = slice7(spell?.mMaxAmmo, maxRank);
  if (!max || max.every((v) => v <= 0)) return undefined;
  const recharge = slice7(spell?.mAmmoRechargeTime, maxRank) ?? [];
  return { max, rechargeTime: recharge, ...(spell?.mAmmoNotAffectedByCDR === true ? { rechargeIgnoresHaste: true as const } : {}) };
}

interface AbilityBase {
  id: string;
  slot: AbilitySlot;
  group?: string;
  name: string;
  tooltip: string;
  icon: AbilityIcon;
  maxRank: number;
  spell: Json;
  ddSpell: Json | null;
  scopeSpells: Json[];
}

function buildAbility(base: AbilityBase, idx: SpellIndex, championId: string, championResource: { type: ResourceType; name: string }): Ability {
  const { spell, ddSpell, maxRank } = base;
  const ctx: BuildContext = { championId, scopeSpells: base.scopeSpells, maxRank, ddSpell };
  const values = buildValues(base.tooltip, ctx, idx, spell);
  const isPassive = base.slot === 'P';

  const cooldownFromDd = ddSpell && Array.isArray(ddSpell.cooldown) ? dedupe((ddSpell.cooldown as number[]).slice(0, maxRank)) : undefined;
  const cooldownFromCd = slice7(spell?.cooldownTime, maxRank);
  const cooldown = isPassive ? (cooldownFromCd && cooldownFromCd.some((v) => v > 0) ? cooldownFromCd : []) : (cooldownFromDd ?? cooldownFromCd ?? []);

  const ability: Ability = {
    id: base.id,
    slot: base.slot,
    name: base.name,
    tooltip: base.tooltip,
    icon: base.icon,
    maxRank,
    isToggle: false,
    cost: isPassive ? null : buildCost(ddSpell, spell, maxRank, championResource),
    cooldown,
    values,
    unparsedCount: values.filter((v) => v.unparsed || containsUnparsed(v.expr)).length,
  };
  // `bIsToggleSpell` is also set for recast / helper spells (Annie R); a real toggle says so in its tooltip or costs per second.
  ability.isToggle = spell?.bIsToggleSpell === true && (/<toggle>/i.test(base.tooltip) || ability.cost?.perSecond === true);
  if (base.group) ability.group = base.group;
  if (ability.cooldown.length === 0 && !isPassive) {
    const cdv = values.find((v) => /^[a-z]*[qwer]cd$/.test(v.id) && !v.unparsed);
    if (cdv) ability.cooldownValueId = cdv.id;
  }
  // A value that only repeats another one for the tooltip ("xtooltip" next to "x") is display-only; a lone "...tooltip" value is real.
  const ids = new Set(values.map((v) => v.id));
  for (const v of values) {
    if (v.kind === 'buff' && /tooltip/.test(v.id) && ids.has(v.id.replace(/_?tooltip_?/g, ''))) v.tooltipOnly = true;
  }
  linkWindows(ability);
  if (spell?.mCooldownNotAffectedByCDR === true) ability.cooldownIgnoresHaste = true;
  const charges = buildCharges(spell, maxRank);
  if (charges) ability.charges = charges;
  const range = slice7(spell?.castRange, maxRank);
  if (range && !range.every((v) => v === 0) && !isPassive) ability.range = range;
  const radius = slice7(spell?.castRadius, maxRank);
  if (radius && !radius.every((v) => v === 0) && !isPassive) ability.radius = radius;
  if (typeof spell?.castConeDistance === 'number' && spell.castConeDistance > 0 && typeof spell.castConeAngle === 'number') {
    ability.coneDistance = spell.castConeDistance;
    ability.coneAngle = spell.castConeAngle;
  }
  if (typeof spell?.mLineWidth === 'number' && spell.mLineWidth > 0) ability.width = spell.mLineWidth;
  const missile = typeof spell?.missileSpeed === 'number' && spell.missileSpeed > 0 ? spell.missileSpeed : spell?.mMissileSpec?.movementComponent?.mSpeed;
  if (typeof missile === 'number' && missile > 0) ability.missileSpeed = missile;
  const castTime = typeof spell?.spellCastTime === 'number' ? spell.spellCastTime : spell?.mCastTime;
  if (typeof castTime === 'number' && castTime > 0 && !isPassive) ability.castTime = castTime;
  const channel = findCaseInsensitive<number>(spell, 'mChannelDuration');
  if (typeof channel === 'number' && channel > 0) ability.channelDuration = channel;
  if (spell?.mRollForCriticalHit === true) ability.canCrit = true;
  if (spell?.mApplyAttackEffect === true || values.some((v) => v.kind === 'onHit')) ability.empoweredAttack = true;
  return ability;
}

// ---------------------------------------------------------------------------
// The champion
// ---------------------------------------------------------------------------

/** Slot letter of a spell object: icon file name (`Nidalee_Q2`, `JayceQ_Ranged`, `Q_Calibrum`, `EliseSpiderQ`) or the ability object name. */
function slotLetter(spell: Json, aoName: string | undefined): AbilitySlot | null {
  const raw = (spell?.mImgIconName as string[] | undefined)?.[0];
  const file = raw ? (raw.split('/').pop() ?? '').replace(/\.dds$/i, '') : '';
  const m =
    /^[A-Za-z]*?([QWER])_[A-Za-z]+$/.exec(file) ??
    /^([QWER])_/.exec(file) ??
    /(?:^|[_-])([QWER])\d*$/i.exec(file) ??
    /[a-z]([QWER])$/.exec(file) ??
    (aoName ? /([QWER])(?:Ability)?$/.exec(aoName) : null);
  if (!m) return null;
  const letter = m[1]!.toUpperCase();
  return letter === 'Q' || letter === 'W' || letter === 'E' || letter === 'R' ? letter : null;
}

/** "EliseSpiderQ" -> "Spider", "AatroxQ2" -> "Recast 2", "RekSaiWBurrowed" -> "Burrowed". */
function formLabelFromName(id: string, championId: string): string {
  const rest = stripChampion(id, championId).replace(/^[QWER](?=[A-Z]|\d|$)/, '').replace(/[QWER]\d*$/, (m) => (/\d/.test(m) ? m : '')).trim();
  const digits = /^[QWER]?(\d*)$/.exec(rest);
  if (digits) return digits[1] ? `Recast ${digits[1]}` : 'Recast';
  return humanize(rest);
}

export function buildChampionAbilities(input: AbilityParserInput): ChampionAbilities {
  const { championId, dd, cd } = input;
  const idx = indexFile(cd);
  const root = idx.root;
  const resourceName = String(dd?.partype ?? '');
  const championResource = { type: resourceFromName(resourceName), name: resourceName || 'None' };
  const abilities: Ability[] = [];
  if (!root) return { version: input.version, patchFolder: input.patchFolder, championId, resource: championResource.type, resourceName: championResource.name, abilities, statOverrides: parseRootStatOverrides(root) };

  const primaryPaths: string[] = (root.spells as string[]) ?? [];
  const passivePath: string | undefined = root.mCharacterPassiveSpell;
  const slotOfPath = new Map<string, AbilitySlot>();
  primaryPaths.forEach((p, i) => { if (SLOTS[i]) slotOfPath.set(p, SLOTS[i]!); });
  if (passivePath) slotOfPath.set(passivePath, 'P');

  // Ability objects: which AO belongs to which primary slot.
  const aoSlot = new Map<string, AbilitySlot>();
  for (const [path, ao] of idx.aoByPath) {
    const members: string[] = [ao.mRootSpell, ...((ao.mChildSpells as string[]) ?? [])].filter(Boolean);
    const hit = members.map((m) => slotOfPath.get(m)).find(Boolean);
    if (hit) aoSlot.set(path, hit);
  }
  const aoOfSpell = new Map<string, string>();
  for (const [path, ao] of idx.aoByPath) {
    for (const m of [ao.mRootSpell, ...((ao.mChildSpells as string[]) ?? [])]) if (m && !aoOfSpell.has(m)) aoOfSpell.set(m, path);
  }
  const allSpellsTail = [...idx.spells.entries()].filter(([p]) => !/BasicAttack|CritAttack/i.test(p)).map(([, o]) => o.mSpell);

  const scopeFor = (path: string): Json[] => {
    const own = idx.spells.get(path)?.mSpell;
    const ao = aoOfSpell.get(path);
    const siblings = ao ? ([idx.aoByPath.get(ao)?.mRootSpell, ...((idx.aoByPath.get(ao)?.mChildSpells as string[]) ?? [])] as string[]) : [];
    const sib = siblings.filter((p) => p && p !== path).map((p) => idx.spells.get(p)?.mSpell).filter(Boolean);
    return [own, ...sib, ...allSpellsTail.filter((s) => s !== own && !sib.includes(s))].filter(Boolean);
  };

  // --- primary abilities -----------------------------------------------------
  const primaries: Ability[] = [];
  const primaryIcons = new Map<AbilitySlot, Set<string>>();
  const addIcon = (slot: AbilitySlot, file: string | undefined) => {
    if (!file) return;
    primaryIcons.set(slot, (primaryIcons.get(slot) ?? new Set()).add(file));
  };
  const ddSpells: Json[] = (dd?.spells as Json[]) ?? [];
  primaryPaths.forEach((path, i) => {
    const slot = SLOTS[i];
    const spell = idx.spells.get(path)?.mSpell;
    if (!slot || !spell) return;
    const ddSpell = ddSpells[i] ?? null;
    const maxRank = typeof ddSpell?.maxrank === 'number' ? (ddSpell.maxrank as number) : DEFAULT_MAX_RANK[slot];
    const icon: AbilityIcon = ddSpell?.image?.full ? { dd: { full: ddSpell.image.full, group: 'spell' } } : { cdragon: lowerIconPath(spell) };
    addIcon(slot, iconFile(spell));
    primaries.push(buildAbility({
      id: objectName(path), slot, name: ddSpell?.name ?? humanize(stripChampion(objectName(path), championId)),
      tooltip: ddSpell?.tooltip ?? '', icon, maxRank, spell, ddSpell, scopeSpells: scopeFor(path),
    }, idx, championId, championResource));
  });
  if (passivePath && idx.spells.get(passivePath)?.mSpell) {
    const spell = idx.spells.get(passivePath)!.mSpell;
    const ddPassive = dd?.passive ?? null;
    addIcon('P', iconFile(spell));
    primaries.unshift(buildAbility({
      id: objectName(passivePath), slot: 'P', name: ddPassive?.name ?? humanize(stripChampion(objectName(passivePath), championId)),
      tooltip: ddPassive?.description ?? '',
      icon: ddPassive?.image?.full ? { dd: { full: ddPassive.image.full, group: 'passive' } } : { cdragon: lowerIconPath(spell) },
      maxRank: 1, spell, ddSpell: null, scopeSpells: scopeFor(passivePath),
    }, idx, championId, championResource));
  }

  // --- other forms --------------------------------------------------------------
  const labelCandidates = new Set<string>();
  for (const s of ddSpells) for (const l of keywordLabels(String(s.tooltip ?? ''))) labelCandidates.add(l);
  const forms: Ability[] = [];
  const seenFormKey = new Set<string>();
  const formPaths = [...idx.spells.keys()].sort();
  for (const path of formPaths) {
    if (slotOfPath.has(path)) continue;
    const obj = idx.spells.get(path)!;
    const spell = obj.mSpell;
    const name = objectName(path);
    if (HELPER_NAME.test(name) || /BasicAttack|CritAttack/i.test(name) || name.startsWith('{')) continue;
    const ao = aoOfSpell.get(path);
    const hasKeyName = /^Spell_.*_Name$/.test(String(spell.mClientData?.mTooltipData?.mLocKeys?.keyName ?? ''));
    const cds = slice7(spell.cooldownTime, 5) ?? [];
    const hasData = Boolean(spell.DataValues?.length) || Object.keys(spell.mSpellCalculations ?? {}).length > 0;
    // A real castable form has a cooldown, a localised name or its own numbers; the rest are helper spells.
    if (!(hasKeyName || cds.some((c) => c > 0) || (hasData && (!ao || idx.aoByPath.get(ao)?.mRootSpell === path)))) continue;
    const aoName = ao ? objectName(ao) : undefined;
    const slot = (ao ? aoSlot.get(ao) : undefined) ?? slotLetter(spell, aoName);
    if (!slot) continue;
    const file = iconFile(spell);
    // Same icon as a primary of this slot: it is a helper / recast of that ability, folded into it.
    if (file && primaryIcons.get(slot)?.has(file)) continue;
    const key = `${slot}|${file ?? name}`;
    if (seenFormKey.has(key)) continue;
    seenFormKey.add(key);
    // A form without numbers of its own is only kept when it is a real cast: own localised name, root of its own ability
    // object, or a numbered recast icon (Aatrox_Q2, LeeSin_Q2). Everything else (Teemo E DoT, Jhin E trap, ...) is a helper.
    const strong = hasKeyName || (ao !== undefined && idx.aoByPath.get(ao)?.mRootSpell === path) || /[QWER]\d+$/i.test((file ?? '').replace(/\.png$/, ''));
    const form = buildAbility({
      id: name, slot, name: humanize(stripChampion(name, championId)), tooltip: '', icon: { cdragon: lowerIconPath(spell) },
      maxRank: DEFAULT_MAX_RANK[slot], spell, ddSpell: null, scopeSpells: scopeFor(path),
    }, idx, championId, championResource);
    if (form.values.length === 0 && (!strong || (!form.cost && !form.cooldown.some((c) => c > 0.5)))) continue;
    forms.push(form);
  }

  // Forms with nothing to show (no numbers, no cost, no cooldown) are helper spells.
  for (let i = forms.length - 1; i >= 0; i--) {
    const f = forms[i]!;
    if (f.values.length === 0 && !f.cost && !f.cooldown.some((c) => c > 0) && !f.cooldownValueId) forms.splice(i, 1);
  }

  // Aphelios: the five weapons are forms of Q; their auto attack info goes above the weapon's Q.
  if (championId === 'Aphelios') {
    for (const f of forms) {
      const m = /^Aphelios(\w+?)Q$/.exec(f.id);
      if (m && f.slot === 'Q') {
        f.group = m[1]!;
        const own = idx.spells.get([...idx.spells.keys()].find((p) => objectName(p) === f.id) ?? '')?.mSpell;
        const range = (own?.DataValues as Json[] | undefined)?.find((d) => d.name === 'AttackRange')?.values?.[1];
        f.weaponAttack = { name: m[1]!, values: [], ...(typeof range === 'number' ? { range } : {}) };
      }
    }
  }

  // Group labels. Transforming champions (a primary tooltip starts with a form label such as "Human Form:") get the label of the
  // other form from the tooltips (or from the spell name); recasts of other champions are labelled "Recast".
  const formSlots = new Set(forms.map((f) => f.slot));
  if (forms.length > 0 && championId !== 'Aphelios') {
    const used = new Set<string>();
    for (const p of primaries) {
      const l = leadingFormLabel(p.tooltip);
      if (l && formSlots.has(p.slot)) { p.group = l; used.add(l); }
    }
    const transforms = used.size > 0;
    const alt = [...labelCandidates].find((l) => !used.has(l) && !/passive|active/i.test(l) && /form|cannon|gnar/i.test(l));
    for (const f of forms) {
      const own = formLabelFromName(f.id, championId);
      f.group = transforms ? (alt ?? own) : own;
    }
  }

  // A primary without any data whose slot has forms (Aphelios' tooltip wrapper) is dropped.
  const keptPrimaries = primaries.filter((p) => !(p.slot !== 'P' && formSlots.has(p.slot) && p.values.length === 0 && !/[a-z]{4}/i.test(p.tooltip.replace(/\{\{[^}]*\}\}/g, ''))));
  const order = (s: AbilitySlot) => ['P', 'Q', 'W', 'E', 'R'].indexOf(s);
  const all = [...keptPrimaries, ...forms].sort((a, b) => order(a.slot) - order(b.slot));
  return { version: input.version, patchFolder: input.patchFolder, championId, resource: championResource.type, resourceName: championResource.name, abilities: all, statOverrides: parseRootStatOverrides(root) };
}
