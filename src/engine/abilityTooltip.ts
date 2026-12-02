/**
 * Data Dragon tooltip text -> placeholder tokens with the tag that wraps them and the words around them.
 * Pure. Example: `<magicDamage>{{ totaldamage }} magic damage</magicDamage>` gives one token
 * `{ name: 'totaldamage', tag: 'magicDamage' }`.
 */

/** Tags that carry meaning for classification (the others, such as keywordMajor / attention / rules, are skipped). */
const MEANINGFUL_TAGS = new Set([
  'magicDamage', 'physicalDamage', 'trueDamage', 'healing', 'shield', 'speed', 'attackSpeed', 'status', 'OnHit',
  'scaleAD', 'scaleAP', 'scaleArmor', 'scaleMR', 'scaleHealth', 'scaleMana', 'lifeSteal', 'omnivamp', 'armorPen', 'magicPen',
  'scaleLevel', 'slow', 'toggle', 'keywordStealth',
]);

export interface TooltipToken {
  /** Raw text inside the braces, e.g. `spell.gnarq:slowamount*100`. */
  raw: string;
  /** Lower-case value name without prefix, multiplier and `.N` suffix. */
  name: string;
  /** Lower-case spell name of a `spell.x:` prefix. */
  spell?: string;
  /** `*100` / `*-100` multiplier: the tooltip prints the value as a percent. */
  mult?: number;
  /** `name.N`: explicit index into the value array. */
  index?: number;
  /** Innermost meaningful wrapping tag. */
  tag: string | null;
  /** Plain text before the token (same sentence, last ~80 chars), other tokens shown as `#`. */
  before: string;
  /** Plain text after the token (same sentence, next ~60 chars). */
  after: string;
  /** Part of the tooltip: after a "Passive:" label, after an "Active:" label, or neither. */
  section: 'passive' | 'active' | null;
}

const IGNORED_NAMES = new Set(['spellmodifierdescriptionappend', 'abilityresourcename', 'cost', 'cooldown']);

export function parseTokenName(raw: string): Pick<TooltipToken, 'name' | 'spell' | 'mult' | 'index'> {
  let text = raw.trim().toLowerCase();
  let mult: number | undefined;
  const m = /\*\s*(-?[\d.]+)\s*$/.exec(text);
  if (m) {
    mult = Number(m[1]);
    text = text.slice(0, m.index).trim();
  }
  let spell: string | undefined;
  const colon = text.indexOf(':');
  if (colon >= 0) {
    spell = text.slice(0, colon).replace(/^spell\./, '');
    text = text.slice(colon + 1);
  }
  let index: number | undefined;
  const dot = /^(.*)\.(\d+)$/.exec(text);
  if (dot) {
    text = dot[1]!;
    index = Number(dot[2]);
  }
  return { name: text, spell, mult, index };
}

/** Plain text of a tooltip: tags removed, placeholders replaced by `#`. Used for the `before` / `after` context. */
interface Piece { kind: 'text' | 'token'; text: string; tag: string | null; raw?: string; section: 'passive' | 'active' | null }

export function parseTooltip(text: string): TooltipToken[] {
  const pieces: Piece[] = [];
  const stack: string[] = [];
  // Only <spellPassive> / <spellActive> labels open a section; a passive section ends at the next paragraph break (two <br>).
  let section: 'passive' | 'active' | null = null;
  let lastBrEnd = -1;
  const re = /<(\/?)([A-Za-z]\w*)[^>]*?(\/?)>|\{\{([^{}]*?)\}\}/g;
  let last = 0;
  const innermost = (): string | null => {
    for (let i = stack.length - 1; i >= 0; i--) if (MEANINGFUL_TAGS.has(stack[i]!)) return stack[i]!;
    return null;
  };
  // A <spellPassive> / <spellActive> tag only opens a section when its label text says so ("Passive", "Active");
  // "<spellPassive>Mantle Stance:" or "<spellPassive>Active:" open nothing.
  let pendingLabel = false;
  const pushText = (t: string) => {
    if (pendingLabel && t.trim()) {
      pendingLabel = false;
      if (/^\s*passive\b/i.test(t)) section = 'passive';
      else if (/^\s*active\b/i.test(t)) section = 'active';
    }
    if (t) pieces.push({ kind: 'text', text: t.replace(/&nbsp;/g, ' '), tag: innermost(), section });
  };
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    pushText(text.slice(last, m.index));
    last = re.lastIndex;
    if (m[4] !== undefined) {
      // `{{ Spell_X_{{ f1 }} }}`: a nested localisation key, not a value.
      if (text[m.index - 1] === '_') { pieces.push({ kind: 'text', text: '', tag: null, section }); continue; }
      pieces.push({ kind: 'token', text: '#', tag: innermost(), raw: m[4], section });
    } else {
      const closing = m[1] === '/';
      const selfClosing = m[3] === '/';
      const name = m[2]!;
      if (!closing && (name === 'spellPassive' || name === 'spellActive')) pendingLabel = true;
      if (/^br$/i.test(name)) {
        if (lastBrEnd >= 0 && text.slice(lastBrEnd, m.index).trim() === '' && section === 'passive') section = null;
        lastBrEnd = re.lastIndex;
      }
      if (/^br$/i.test(name)) pieces.push({ kind: 'text', text: ' | ', tag: null, section });
      else if (closing) {
        const at = stack.lastIndexOf(name);
        if (at >= 0) stack.length = at;
      } else if (!selfClosing) stack.push(name);
    }
  }
  pushText(text.slice(last));

  const plain = pieces.map((p) => p.text).join('');
  const tokens: TooltipToken[] = [];
  let offset = 0;
  for (const p of pieces) {
    const start = offset;
    offset += p.text.length;
    if (p.kind !== 'token' || p.raw === undefined) continue;
    const parsed = parseTokenName(p.raw);
    if (!parsed.name || IGNORED_NAMES.has(parsed.name) || !/^[a-z0-9_.]/.test(parsed.name)) continue;
    let before = plain.slice(Math.max(0, start - 100), start);
    const cut = Math.max(before.lastIndexOf('. '), before.lastIndexOf(' | '));
    if (cut >= 0) before = before.slice(cut + 2);
    let after = plain.slice(offset, offset + 80);
    const cutAfter = after.search(/\. | \| /);
    if (cutAfter >= 0) after = after.slice(0, cutAfter);
    tokens.push({ raw: p.raw.trim(), ...parsed, tag: p.tag, before: before.trimStart(), after, section: p.section });
  }
  return tokens;
}

/** The leading `<keywordMajor>Human Form:</keywordMajor>` label of a tooltip (form label), without the colon. */
export function leadingFormLabel(tooltip: string): string | null {
  const m = /^\s*(?:<[^>]+>\s*)*<keywordMajor>([^<]+?):?\s*<\/keywordMajor>/.exec(tooltip);
  return m ? m[1]!.trim() : null;
}

/** All `<keywordMajor>Label</keywordMajor>` labels of a tooltip, colon removed. */
export function keywordLabels(tooltip: string): string[] {
  const out: string[] = [];
  for (const m of tooltip.matchAll(/<keywordMajor>([^<]+?):?\s*<\/keywordMajor>/g)) out.push(m[1]!.trim());
  return out;
}
