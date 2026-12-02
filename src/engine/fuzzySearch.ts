/**
 * Fuzzy search for champion and item names. Pure, framework-free. See features/search.md.
 */

/** Lowercase, accents/apostrophes/dots removed, other non-letter/digit runs become one space, trimmed. */
export function normalizeSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’`.]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Damerau–Levenshtein distance (optimal string alignment: adjacent transpositions count 1). */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[m][n];
}

/** Allowed typos by compact query length: <= 3 none, 4-7 one, >= 8 two. */
export function typoBudget(compactLength: number): number {
  if (compactLength <= 3) return 0;
  return compactLength <= 7 ? 1 : 2;
}

const noSpaces = (s: string): string => s.replace(/ /g, '');

/**
 * Score of `query` against a name (and optional aliases; strong aliases are hand-written exact
 * abbreviations that beat a name prefix, 95): null = no match, higher = better.
 * An empty or whitespace query matches everything (score 0).
 */
export function fuzzyScore(
  query: string,
  name: string,
  aliases: string[] = [],
  strongAliases: string[] = [],
): number | null {
  const q = normalizeSearch(query);
  if (q === '') return 0;
  const qc = noSpaces(q);
  const n = normalizeSearch(name);
  const nc = noSpaces(n);
  const words = n.split(' ').filter((w) => w !== '');

  if (q === n || qc === nc) return 100;
  const strong = strongAliases.map(normalizeSearch).filter((a) => a !== '');
  if (strong.some((a) => a === q || noSpaces(a) === qc)) return 95;
  if (n.startsWith(q) || nc.startsWith(qc)) return 90;

  const als = aliases.map(normalizeSearch).filter((a) => a !== '');
  if (als.some((a) => a === q || noSpaces(a) === qc)) return 80;
  if (qc.length >= 2 && words.map((w) => w[0]).join('') === qc) return 75;
  if (words.some((w) => w.startsWith(q))) return 70;
  if (qc.length >= 3 && [...als, ...strong].some((a) => a.startsWith(q) || noSpaces(a).startsWith(qc))) return 65;
  if (n.includes(q) || nc.includes(qc)) return 60;

  const budget = typoBudget(qc.length);
  if (budget === 0) return null;
  let best = Infinity;
  const consider = (target: string): void => {
    best = Math.min(best, damerauLevenshtein(qc, target));
  };
  consider(nc);
  consider(nc.slice(0, qc.length));
  for (const w of words) {
    consider(w);
    consider(w.slice(0, qc.length));
  }
  return best <= budget ? 50 - 10 * best : null;
}

/** Champions matching the query. With a query: best score first, ties by name; without: input order. */
export function searchChampions<T extends { id: string; name: string }>(champions: T[], query: string): T[] {
  if (normalizeSearch(query) === '') return champions;
  return champions
    .map((c) => ({ c, s: fuzzyScore(query, c.name, [c.id]) }))
    .filter((x): x is { c: T; s: number } => x.s !== null)
    .sort((a, b) => b.s - a.s || a.c.name.localeCompare(b.c.name))
    .map((x) => x.c);
}
