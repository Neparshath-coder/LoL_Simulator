# Feature: Fuzzy search (champions and items)

> Status: implemented

## Purpose

Search boxes forgive typos and understand abbreviations: "mlphite" finds Malphite,
"kaisa" finds Kai'Sa, "mf" finds Miss Fortune, "ie" finds Infinity Edge, "bork" finds
Blade of the Ruined King. It is used by every search box:

- Champion picker (build calculator) and the Champions page grid
- Item shop (build calculator) and the Items page table (via `filterItems`)

## Engine (`src/engine/fuzzySearch.ts`, pure, tested)

`fuzzyScore(query, name, aliases = [], strongAliases = []) → number | null`: `null` = no match, otherwise a
score where **higher is better**. Callers filter by `!== null`; an empty (or whitespace)
query matches everything.

### Normalisation

Query, name and aliases are normalised the same way: lowercase, accents removed (NFD +
strip combining marks), apostrophes and dots removed (`Kai'Sa` → `kaisa`,
`B. F. Sword` → `b f sword`, still found by "bf sword" via the compact form), every other non-letter/digit run becomes one space, trimmed.
**Words** = the normalised name split on spaces. The **compact** form = normalised with
spaces removed (`chogath`, `missfortune`).

### Match kinds (best one wins)

| Score | Kind | Example |
|---|---|---|
| 100 | exact (normalised or compact equal) | "kaisa" → Kai'Sa |
| 95 | strong alias exact (hand-written `EXTRA_ITEM_ALIASES`) | "th" → Titanic Hydra (beats The Collector's name prefix) |
| 90 | name prefix (normalised or compact) | "malph" → Malphite, "missf" → Miss Fortune |
| 80 | alias exact | "ie" → Infinity Edge, "bork" → Blade of the Ruined King |
| 75 | initials = query (≥ 2 letters, first letter of each word) | "mf" → Miss Fortune, "tf" → Twisted Fate, "botrk" → Blade of the Ruined King |
| 70 | word prefix (some word starts with the query) | "fortune" → Miss Fortune |
| 65 | alias prefix, normal or strong (query ≥ 3 chars) | "rapid" → Rapid Firecannon (alias "rapidfire") |
| 60 | substring of normalised or compact name | "phit" → Malphite |
| 50 − 10 × d | typo: Damerau–Levenshtein distance d ≤ max to the compact name, to its prefix of the query's length, or to any word / word prefix | "mlphite", "jnix", "infnity" |

Typo budget by query length (compact): ≤ 3 chars → 0 (no typos), 4–7 → 1, ≥ 8 → 2.
Aliases never get typo or substring matching (they are short and noisy).

### Aliases

- **Items**: Data Dragon `colloq` (e.g. `";brk;bork;bork;bork;botrk"`), split on `;`,
  trimmed, normalised, empty and duplicate entries dropped → `Item.aliases`. Data-driven, no
  hard-coded abbreviations. Some aliases are category words (`"lethality"`, `"grievous"`,
  `"red"`), so "lethality" also lists the lethality items; that is intended.
- **Items, extra**: community abbreviations Data Dragon lacks live in
  `src/engine/itemAliases.ts` (`EXTRA_ITEM_ALIASES`, keyed by normalised item name; CLAUDE.md
  exception). They are applied **at search time**
  (`itemSearchAliases(item)` → `{ aliases, strong }`: `colloq` aliases are normal (80), the
  hand-written ones are strong (95), because they were chosen on purpose while `colloq` has loose
  category words such as "red"), so editing the list needs no cache bump. An entry whose item no
  longer exists does nothing. Examples: ldr, dcap, zerks, sorcs, mercs, tabis, ionians,
  shojin, morello, rylais, mejais, shiv, dd, er, th, im, hb, eon, maw, locket, surge. An alias that
  is a name prefix of another shown item is left out ("greaves", "sorc", "lucidity", "merc").
- **Champions**: the Data Dragon `id` (`MonkeyKing` → "Wukong" is also found by
  "monkeyking"). No other aliases.

### Ranking

- **Champion picker / Champions page**: with a query, results are sorted by score
  (highest first), ties alphabetical; without a query alphabetical as before. Enter / Tab in
  the picker picks the first shown champion, which is therefore the best match.
- **Item shop**: the grid stays grouped by tier and sorted by cost, but **Enter picks the
  highest-scoring pickable item** (ties: display order), not the first one in the grid.
- **Items page**: the table keeps its column sort.

## Limitations

- Typos are only forgiven from 4 characters on, so "jnx" does not find Jinx; 4–7 character
  queries allow one edit, so "mlphit" (two edits) does not find Malphite.
- A name prefix (90) beats a `colloq` alias (80): an item whose name starts with the query wins
  over one that only has it as `colloq` alias. Hand-written aliases (95) win over name prefixes,
  so they must not be ambiguous ("merc" is not one: Mercurial Scimitar vs Mercury's Treads).
- Only champion names, champion ids and item names/`colloq` are searched (not titles,
  descriptions or champion nicknames such as "j4" or "voli"; some nicknames work by accident,
  e.g. "asol" finds Aurelion Sol through the typo match).
- 4-character queries are a bit loose: "nami" also lists Camille and Samira (typo score 40,
  below real matches, so Enter is unaffected).
