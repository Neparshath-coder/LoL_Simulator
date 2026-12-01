import type { StatBlock } from '../types';

/** Stat colour kinds (see features/stat-colors.md). Each one is a CSS class `stat-<kind>`. */
export type StatColorKind =
  | 'ad' | 'ap' | 'health' | 'mana' | 'armor' | 'mr' | 'as' | 'crit' | 'ms' | 'haste'
  | 'heal' | 'shield' | 'true' | 'adaptive' | 'status' | 'gold';

export const STAT_COLOR_KINDS: readonly StatColorKind[] = [
  'ad', 'ap', 'health', 'mana', 'armor', 'mr', 'as', 'crit', 'ms', 'haste',
  'heal', 'shield', 'true', 'adaptive', 'status', 'gold',
];

/** Riot description tag (lower case) -> colour kind. */
export const TAG_KIND: ReadonlyMap<string, StatColorKind> = new Map<string, StatColorKind>([
  ['scalead', 'ad'], ['physicaldamage', 'ad'], ['scalelethality', 'ad'], ['armorpen', 'ad'],
  ['scaleap', 'ap'], ['magicdamage', 'ap'],
  ['scalehealth', 'health'], ['health', 'health'],
  ['scalemana', 'mana'],
  ['scalearmor', 'armor'],
  ['scalemr', 'mr'],
  ['attackspeed', 'as'],
  ['scalecrit', 'crit'],
  ['speed', 'ms'], ['ms', 'ms'],
  ['lifesteal', 'heal'], ['omnivamp', 'heal'], ['healing', 'heal'],
  ['shield', 'shield'],
  ['truedamage', 'true'],
  ['status', 'status'],
  ['gold', 'gold'],
]);

export interface RuneTextSegment {
  text: string;
  kind: StatColorKind | null;
}

/** One tooltip line: the plain text, its coloured segments, the resolved-number notes, and an optional line total. */
export interface RuneTextLine {
  text: string;
  /** Joined segment texts equal `text`. */
  segments: RuneTextSegment[];
  notes: RuneTextSegment[];
  total: number | null;
}

export interface RuneTextContext {
  level: number;
  total: StatBlock;
  base: StatBlock;
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const TAG_RE = /<[^>]*>/g;
const TAG_NAME_RE = /^<\s*(\/)?\s*([a-zA-Z][\w-]*)/;
const ADAPTIVE_FONT_RE = /\bcolor\s*=\s*['"]?\s*#48c4b7/i;

/** Kind of an opening tag, or null when unknown. */
function openTagKind(tag: string, name: string): StatColorKind | null {
  if (name === 'font') return ADAPTIVE_FONT_RE.test(tag) ? 'adaptive' : null;
  return TAG_KIND.get(name) ?? null;
}

interface Char { ch: string; kind: StatColorKind | null }

/** HTML -> lines of (character, tag kind) pairs, whitespace-collapsed and trimmed, empty lines dropped. */
function parseLines(html: string): Char[][] {
  const lines: Char[][] = [];
  let cur: Char[] = [];
  const flush = () => {
    // collapse whitespace and trim
    const out: Char[] = [];
    for (const c of cur) {
      if (/\s/.test(c.ch)) {
        if (out.length > 0 && out[out.length - 1].ch !== ' ') out.push({ ch: ' ', kind: c.kind });
      } else out.push(c);
    }
    while (out.length > 0 && out[out.length - 1].ch === ' ') out.pop();
    if (out.length > 0) lines.push(out);
    cur = [];
  };
  const stack: { name: string; kind: StatColorKind | null }[] = [];
  const currentKind = (): StatColorKind | null => {
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i].kind) return stack[i].kind;
    return null;
  };
  const addText = (raw: string) => {
    const text = decodeEntities(raw);
    const kind = currentKind();
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\n') flush();
      else cur.push({ ch, kind });
    }
  };

  let last = 0;
  for (const m of html.matchAll(TAG_RE)) {
    addText(html.slice(last, m.index));
    last = (m.index ?? 0) + m[0].length;
    const tag = m[0];
    const nm = TAG_NAME_RE.exec(tag);
    if (!nm) continue;
    const closing = nm[1] !== undefined;
    const name = nm[2].toLowerCase();
    if (name === 'br' || (name === 'li' && !closing)) {
      flush();
    } else if (closing) {
      const idx = stack.map((s) => s.name).lastIndexOf(name);
      if (idx >= 0) stack.length = idx;
    } else if (!/\/\s*>$/.test(tag) && name !== 'li') {
      stack.push({ name, kind: openTagKind(tag, name) });
    }
  }
  addText(html.slice(last));
  flush();
  return lines;
}

/** Data Dragon HTML -> plain-text lines. `<br>` and `<li>` start a new line; empty lines are dropped. */
export function descriptionLines(html: string): string[] {
  if (typeof html !== 'string') return [];
  try {
    return parseLines(html).map((l) => l.map((c) => c.ch).join(''));
  } catch {
    return [];
  }
}

const NUM = String.raw`\d+(?:\.\d+)?`;
const RANGE_RE = new RegExp(String.raw`(?<![\w.])(${NUM})\s*(%|s)?\s*[-–]\s*(${NUM})\s*(%|s)?(?![\w.])`, 'g');
const STAT_ALT = [
  'bonus attack damage', 'attack damage', 'bonus AD', 'AD', 'ability power', 'AP',
  'bonus health', 'maximum health', 'max health', 'health', 'bonus armor', 'armor',
  'bonus magic resist(?:ance)?', 'magic resist(?:ance)?', 'bonus MR', 'MR',
].join('|');
const RATIO_RE = new RegExp(String.raw`(?<![\w.])(?:(\+)\s*)?(${NUM})\s*(%)?\s*(of\s+(?:your\s+)?)?(${STAT_ALT})\b`, 'gi');
/** `+N%` or `N% of your <word>` terms; if the resolver does not recognise one, the line total is unknown. */
const STATLIKE_RE = new RegExp(String.raw`\+\s*${NUM}\s*%|(?<![\w.])${NUM}\s*%\s+of\s+(?:your\s+)?[a-z]+`, 'gi');
const MELEE_RANGED_RE = /^\s*(melee|ranged)\b/i;

/** Normalise a matched stat name to one of: ad, bonus ad, ap, health, bonus health, armor, bonus armor, magic resist, bonus magic resist. */
function normStat(raw: string): string {
  const s = raw.toLowerCase().replace(/\s+/g, ' ').replace('resistance', 'resist').replace('maximum health', 'health').replace('max health', 'health');
  return s
    .replace(/^(bonus )?attack damage$/, '$1ad')
    .replace(/^ability power$/, 'ap')
    .replace(/^(bonus )?mr$/, '$1magic resist');
}

const fmt = (n: number): string => n.toFixed(1);
const fmtNum = (n: number): string => String(Math.round(n * 1000) / 1000);

function statValue(stat: string, ctx: RuneTextContext): number | null {
  const t = ctx.total;
  const b = ctx.base;
  switch (stat) {
    case 'bonus ad': return t.attackDamage - b.attackDamage;
    case 'ad': return t.attackDamage;
    case 'ap': return t.abilityPower;
    case 'bonus health': return t.hp - b.hp;
    case 'health': return t.hp;
    case 'bonus armor': return t.armor - b.armor;
    case 'armor': return t.armor;
    case 'bonus magic resist': return t.magicResist - b.magicResist;
    case 'magic resist': return t.magicResist;
    default: return null;
  }
}

function statKind(stat: string): StatColorKind | null {
  if (stat.endsWith('ad')) return 'ad';
  if (stat.endsWith('ap')) return 'ap';
  if (stat.endsWith('health')) return 'health';
  if (stat.endsWith('armor')) return 'armor';
  if (stat.endsWith('magic resist')) return 'mr';
  return null;
}

/** Bare stats that are too ambiguous to treat as a ratio without "+" or "of (your)" ("below 50% health"). */
const AMBIGUOUS = new Set(['health', 'armor', 'magic resist']);

interface RatioTerm { index: number; length: number; stat: string; factor: number; pct: boolean; num: number }

/** Recognised ratio terms of a line (no champion needed). */
function findRatioTerms(text: string): RatioTerm[] {
  const out: RatioTerm[] = [];
  for (const m of text.matchAll(RATIO_RE)) {
    const plus = m[1] !== undefined;
    const num = parseFloat(m[2]);
    const pct = m[3] !== undefined;
    const of = m[4] !== undefined;
    const stat = normStat(m[5]);
    if (!plus && !pct) continue;
    if (!pct && num >= 1) continue; // flat bonus like "+ 8 AP" or "+15 armor", not a ratio
    if (pct && !plus && !of && AMBIGUOUS.has(stat)) continue;
    out.push({ index: m.index ?? 0, length: m[0].length, stat, factor: pct ? num / 100 : num, pct, num });
  }
  return out;
}

/** Group characters into segments; recognised ratio terms in untagged text get their stat's kind. */
function buildSegments(chars: Char[], terms: RatioTerm[]): RuneTextSegment[] {
  const kinds = chars.map((c) => c.kind);
  for (const t of terms) {
    const k = statKind(t.stat);
    if (!k) continue;
    // chars are UTF-16 units, so ratio match indexes line up with them
    for (let i = t.index; i < t.index + t.length && i < kinds.length; i++) if (kinds[i] === null) kinds[i] = k;
  }
  const segs: RuneTextSegment[] = [];
  chars.forEach((c, i) => {
    const prev = segs[segs.length - 1];
    if (prev && prev.kind === kinds[i]) prev.text += c.ch;
    else segs.push({ text: c.ch, kind: kinds[i] });
  });
  return segs;
}

function resolveLine(chars: Char[], ctx: RuneTextContext | null): RuneTextLine {
  const text = chars.map((c) => c.ch).join('');
  const terms = findRatioTerms(text);
  const segments = buildSegments(chars, terms);
  if (!ctx) return { text, segments, notes: [], total: null };

  const notes: RuneTextSegment[] = [];
  const level = Math.min(18, Math.max(1, Math.round(Number.isFinite(ctx.level) ? ctx.level : 1)));
  const f = (level - 1) / 17;

  const ranges: number[] = [];
  for (const m of text.matchAll(RANGE_RE)) {
    const a = parseFloat(m[1]);
    const b = parseFloat(m[3]);
    const unit = m[2] ?? m[4] ?? '';
    const mr = MELEE_RANGED_RE.exec(text.slice((m.index ?? 0) + m[0].length));
    const label = mr ? `${mr[1].toLowerCase()}: ` : '';
    const v = a + (b - a) * f;
    ranges.push(v);
    notes.push({ text: `${label}${m[0].trim()} → ${fmt(v)}${unit} at level ${level} (linear, approx.)`, kind: null });
  }

  const ratios: { index: number; value: number }[] = [];
  for (const t of terms) {
    const sv = statValue(t.stat, ctx);
    if (sv === null || !Number.isFinite(sv)) continue;
    const value = t.factor * sv;
    const shown = t.pct ? `${fmtNum(t.num)}%` : fmtNum(t.factor);
    const raw = text.slice(t.index, t.index + t.length).trim();
    ratios.push({ index: t.index, value });
    notes.push({ text: `${raw} → ${fmt(value)} (${shown} × ${fmtNum(sv)} ${t.stat.replace(/(ad|ap)$/, (x) => x.toUpperCase())})`, kind: statKind(t.stat) });
  }

  const covered = (i: number) => terms.some((t) => i >= t.index && i < t.index + t.length);
  const unresolved = [...text.matchAll(STATLIKE_RE)].some((m) => !covered(m.index ?? 0));

  let total: number | null = null;
  if (ratios.length > 0 && !unresolved && !/\|\||increased by up to/i.test(text)) {
    let start: number | null = null;
    if (ranges.length === 1) {
      start = ranges[0];
    } else if (ranges.length === 0) {
      const before = text.slice(0, ratios[0].index).replace(/\([^)]*\)/g, ' ');
      const m = before.match(new RegExp(String.raw`(?<![\w.])(${NUM})[\s:,(]*$`));
      if (m) start = parseFloat(m[1]);
    }
    if (start !== null) {
      total = start + ratios.reduce((s, r) => s + r.value, 0);
    }
  }
  return { text, segments, notes, total };
}

/**
 * Plain-text tooltip lines for a rune description, with every range and ratio resolved for the
 * given champion/level/build. With a null context the lines are returned without notes or totals.
 * Never throws.
 */
export function resolveRuneText(html: string, ctx: RuneTextContext | null): RuneTextLine[] {
  if (typeof html !== 'string') return [];
  let lines: Char[][];
  try {
    lines = parseLines(html);
  } catch {
    return [];
  }
  return lines.map((chars) => {
    try {
      return resolveLine(chars, ctx);
    } catch {
      const text = chars.map((c) => c.ch).join('');
      return { text, segments: [{ text, kind: null }], notes: [], total: null };
    }
  });
}
