# CLAUDE.md — LoL Simulator

## The problem

League of Legends has ~170 champions and ~200+ purchasable items. Every champion has
base stats that grow per level, and every item adds stats (flat or percentage). Players
constantly ask questions like:

- "How much armor does Malphite have at level 11 with Thornmail and Randuin's?"
- "What is Jinx's auto-attack DPS at level 18 with a full crit build?"
- "Which item gives the most stats per gold?"
- "How much effective HP against physical damage does this build give?"

The in-game client only shows the final number for the champion you are currently
playing, and the wiki shows raw values without letting you combine them. There is no
simple place to **compute and compare theoretical stats** for any champion, at any
level, with any items.

**This project is a website that computes theoretical (pre-fight, "on paper") stats for
all champions and items in League of Legends.** "Theoretical" means: we compute stats
from the official numbers and documented formulas. We do **not** simulate full fights,
ability rotations, enemy behaviour or RNG. Those are future ideas (see `TODO.md`).

### Core goals

1. **Champion stats** — show any champion's stats at any level (1–18) using Riot's
   official per-level growth formula.
2. **Item stats** — list all purchasable items with their stats, cost and gold
   efficiency.
3. **Build calculator** — pick a champion, a level and up to 6 items and see the final
   stats plus derived metrics (effective HP, auto-attack DPS, …).
4. **Champion abilities** — every ability (all forms / weapons) with damage, scalings,
   cost, cooldown, CC, shields, heals, DPS, … per rank and evaluated for a build
   (see `features/abilities.md`).
5. **Always current** — data comes from Riot's Data Dragon (and Community Dragon for ability
   numbers) so a new patch needs no code change.

### Non-goals (for now)

- No backend, no accounts, no database. It is a static site.
- No full combat simulation: abilities are shown and evaluated one at a time (numbers,
  scalings, DPS), but there are no rotations or fights; item passives and actives are
  modelled only as stats, situational stats and shields, see `features/item-effects.md`.
- No use of the authenticated Riot API (match data, summoners).

## Data source

Riot **Data Dragon** (public CDN, no API key):

- Versions: `https://ddragon.leagueoflegends.com/api/versions.json` (first entry = latest patch)
- Champions: `https://ddragon.leagueoflegends.com/cdn/{version}/data/en_US/champion.json`
- Items: `https://ddragon.leagueoflegends.com/cdn/{version}/data/en_US/item.json`
- Images: `https://ddragon.leagueoflegends.com/cdn/{version}/img/champion/{image.full}` and `/img/item/{image.full}`
- Champion detail (abilities text, icons, cooldown/cost/range): `https://ddragon.leagueoflegends.com/cdn/{version}/data/en_US/champion/{Id}.json`

**Community Dragon** (extracted game files, public, no key) — ability numbers, AD growth and the AS ratio, because
Data Dragon's ability damage values are empty and its champion data lacks those two stats:

- `https://raw.communitydragon.org/{major.minor}/plugins/rcp-be-lol-game-data/global/default/v1/perks.json`
  (fallback `latest`) for the stat shard values (Data Dragon has no shard data), see `features/runes.md`.
- `https://raw.communitydragon.org/{major.minor}/game/data/characters/{id}/{id}.bin.json`
  (fallback `latest`), loaded lazily per champion, see `features/abilities.md`.

Known limitations of Data Dragon (must be handled, not ignored):

- Many item stats (ability haste, lethality, armor/magic penetration, omnivamp, heal &
  shield power, …) are **not** in the `stats` object, only in the HTML `description`
  (`<stats>…</stats>` block). They have to be parsed from text.
- `attackspeed` in champion data is the base attack speed; the champion-specific
  **attack speed ratio** is not provided, and `attackdamageperlevel` is 0 for every
  champion (patch 16.23). Both are read from the Community Dragon character record
  (`damagePerLevelModifiable`, `attackSpeedRatioModifiable`), see `features/champion-stats.md`.
- Item data contains non-purchasable / mode-specific items (Arena, ARAM-only, Ornn
  upgrades, turret items). Filter with `gold.purchasable`, `maps["11"]` (Summoner's
  Rift) and `inStore !== false`. Exception: the fully stacked tear items (Muramana, Seraph's
  Embrace, Fimbulwinter, Diadem of Songs) are kept via `specialRecipe`, see `features/data-loading.md`.

## Key formulas

- **Per-level growth** (official): `stat(n) = base + growth × (n − 1) × (0.7025 + 0.0175 × (n − 1))`
- **Units**: every percent stat is stored as a fraction (0.25 = 25%); only the UI multiplies by 100
- **Attack speed**: `AS = baseAS + ratio × (bonusAS + growthAS × levelFactor)` (fractions, ratio from Community Dragon, base AS if missing), capped at 2.5 by default
- **Damage multiplier** from resist r: `100 / (100 + r)` for r ≥ 0, `2 − 100 / (100 − r)` for r < 0
- **Effective HP** = `HP / multiplier(armor)` (magic: same with MR) → `HP × (1 + armor/100)` for armor ≥ 0
- **Move speed**: `(baseMS + flatMS) × (1 + percentMS)`, then soft caps (above 415 ×0.8, above 490 ×0.5)
- **Auto-attack DPS**: `AD × AS × (1 + critChance × (critDamage − 1))`, critDamage = 1.75 base
- **Gold efficiency**: `(Σ stat × goldValuePerStat) / itemCost × 100%`, gold values derived from basic reference items (Long Sword, Amplifying Tome, Cloth Armor, …)

Details live in `features/*.md`.

## Tech stack

- **Vite + React + TypeScript** (strict mode), static build deployable to GitHub Pages
- **Vitest** for unit tests — all stat math must be covered
- Plain CSS (CSS modules or one stylesheet), no UI framework unless decided otherwise
- Commands: `npm install`, `npm run dev`, `npm run build`, `npm test`

## Rules for working in this repo

1. **Pure stat engine.** All formulas live in `src/engine/` as pure, framework-free
   TypeScript functions with unit tests. React components never contain stat math.
2. **Never hard-code patch data.** Champion/item numbers always come from Data Dragon.
   Only gold-value reference items and formula constants may be constants. Exception:
   fallback rune stat shard values (used when Community Dragon `perks.json` cannot be read)
   live in `src/engine/runes.ts` and are documented in `features/runes.md`. Second exception: kill-based champion
   passives and the item numbers missing from Data Dragon's text (Glory per kill/assist,
   Hubris) live in `src/engine/stacks.ts` and are documented in `features/stacks.md`. Third exception:
   role quest numbers Data Dragon does not give (Top level cap 20, Jungle move speed)
   live in `src/engine/roles.ts` and are documented in `features/roles.md`. Fourth exception:
   item passive/active numbers missing from Data Dragon's text (empty placeholders such as
   Sterak's "Gain bonus Attack Damage") live in `src/engine/itemEffects.ts` and are
   documented, with their wiki source, in `features/item-effects.md`. Fifth exception: the
   names of exclusive item passives (Lifeline, Spellblade, …; Data Dragon has no uniqueness
   flags) and the starters exempt from the one-starter rule (Cull, Dark Seal) live in `src/engine/itemRules.ts` and are documented in `features/build-calculator.md`. Sixth exception: community item
   abbreviations missing from Data Dragon's `colloq` ("ldr", "dcap", "zerks", …; search text only, no
   numbers) live in `src/engine/itemAliases.ts` and are documented in `features/search.md`. Numbers that are in
   the Data Dragon text are always parsed instead.
3. **Keep the docs current.** Every change that alters structure or behaviour must
   update the matching docs in the same change:
   - `ARCHITECTURE.md` — current folder structure and data flow
   - `features/<feature>.md` — how each bigger feature works
   - `TODO.md` — add new ideas, remove ones that got implemented
   - `BADIDEAS.md` — ideas we discussed and rejected, **with the reason**
4. **Agent workflow** (requested by the project owner):
   - All code is written by a **sub-agent running Sonnet** (the "Coder").
   - After every code change, a separate **Sonnet sub-agent reviews** the diff (the
     "Reviewer") and reports all bugs.
   - The Reviewer's findings go back to the Coder to fix; repeat until the Reviewer
     finds no real bugs.
   - The main agent plans, writes the docs and coordinates; it does not write
     application code itself.
5. Tests and `npm run build` must pass before a change is considered done.
