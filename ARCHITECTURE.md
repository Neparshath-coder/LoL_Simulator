# Architecture

> Status: **implemented (MVP)**.

## Overview

A static single-page app. All data is fetched from Riot Data Dragon in the browser,
all stat math runs client-side.

```
Data Dragon CDN (+ Community Dragon ability numbers, lazy per champion) ──► src/data (fetch + normalise + cache) ──► src/engine (pure math) ──► src/components / src/pages (React UI)
```

## Folder structure

```
LoL_Simulator/
├── CLAUDE.md, TODO.md, BADIDEAS.md, ARCHITECTURE.md, README.md
├── features/                 # one .md per bigger feature
├── index.html, package.json, tsconfig.json, vite.config.ts
└── src/
    ├── main.tsx              # React entry
    ├── App.tsx               # hash router (#/build = default/home, #/champions[/Id], #/items), nav in that order, loading/error gate
    ├── styles.css            # single dark-friendly stylesheet
    ├── types.ts              # shared types: StatBlock, Champion, Item, RuneTree, Rune, Role, RoleQuestData (units documented there)
    ├── data/
    │   ├── api.ts            # fetch versions/champion/item/runesReforged JSON, image + rune icon URLs, roleIconUrl + classIconUrl + statIconUrl (Community Dragon position / champion class / stat icons), loadGameData()
    │   ├── normalize.ts      # raw Data Dragon -> Champion/Item/RuneTree, item filtering + de-duplication, item roleLock, role quest data (normalizeRoleQuests)
    │   ├── cache.ts          # localStorage cache keyed by version (all access in try/catch), isUsableSnapshot check, withDefaultStats fills missing item stat keys
    │   ├── useGameData.tsx   # <GameDataProvider> + useGameData() hook
    │   ├── abilities.ts      # per-champion ability load (DD champion/{Id}.json + Community Dragon bin, patch folder -> latest fallback), useChampionAbilities hook
    │   └── abilityCache.ts   # localStorage cache of normalised abilities (lolsim:abilities:p{PARSER_VERSION}:{version}:{id}, latest fallback not cached)
    ├── engine/               # pure functions, no React / fetch; *.test.ts next to the code
    │   ├── stats.ts          # STAT_KEYS, emptyStats, addStats
    │   ├── champion.ts       # levelFactor, statAtLevel, attackSpeed (cap 2.5), championStatsAtLevel
    │   ├── items.ts          # sumItemStats, totalGold
    │   ├── itemParser.ts     # <stats> description parsing, Data Dragon stats mapping, merge
    │   ├── goldValues.ts     # gold per stat (ordered pure + residual reference items), fallback report, gold efficiency
    │   ├── derived.ts        # effective HP, damage reduction, auto-attack DPS
    │   ├── moveSpeed.ts      # move speed soft caps
    │   ├── runes.ts          # STAT_SHARDS constants, RunePage, shardStats, adaptiveType, selection helpers, validity, plainText
    │   ├── runeText.ts       # rune longDesc -> plain coloured lines (tag -> stat colour kind), level ranges and AD/AP/health ratios resolved for the build
    │   ├── roles.ts          # Role, ROLES, maxLevelForRole (Top quest: 20), canUseItem, rearrangeSlotsForRole, roleStats (Mid bonus AD/AP, Jungle MS), parseMidBonusPercent
    │   ├── stacks.ts         # StackInputs (kills/assists/rune stacks), rune/item text parsers, champion passive constants, stackStats
    │   ├── itemEffects.ts    # item passives/actives: permanent stats, situational stats, shields, extras (amps, cooldown progression); DD text parsers + wiki constants
    │   ├── itemFilters.ts    # item shop: stat groups (stats + passive text, icon per group), tiers
    │   ├── abilityFormula.ts # Community Dragon formula parts -> ValueExpr, mStat mapping
    │   ├── abilityTooltip.ts # tooltip placeholders with wrapping tag and nearby words
    │   ├── abilityClassify.ts# value kind, damage type, CC type, buff stat, amp / passive-effect roles (heuristics)
    │   ├── abilityParser.ts  # buildChampionAbilities (PARSER_VERSION): forms, Aphelios weapons, costs, charges, values, derived totals
    │   ├── abilities.ts      # evaluate values, cooldown after haste, effectiveCooldown (charges), DPS, DPS while active, damage after resists, rank warnings, buff stats
    │   ├── abilityFixtures.ts# trimmed real DD/CDragon excerpts for tests
    │   ├── abilityView.ts    # ability display rows: wiki-style per-rank strings, scalings, build-evaluated values, slot grouping
    │   ├── abilityBuffs.ts   # checked ability self-buffs -> "From abilities" column (MS soft caps, AS cap)
    │   ├── build.ts          # calculateBuild(champion, level, items, runePage?, stacks?, role?, itemEffects?)
    │   └── fixtures.ts       # small hand-written test fixtures
    ├── components/           # statMeta.ts (stat labels/formatting/colour kinds), ChampionPicker, ItemPicker (in-game-shop layout, see features/item-shop.md), RolePicker, RunePagePicker, StacksPanel, ItemEffectsPanel, AbilityList (abilities on both pages), AbilityBuildPanel (ranks / target / buff stacks), NumberField (number input keeping typed text), LevelSlider, Status, ErrorBoundary
    └── pages/                # Champions, Items, BuildCalculator
```

## Layer rules

- `engine/` imports nothing from React or `data/` — only shared types from `src/types.ts`.
- `data/` turns raw Data Dragon JSON into our own normalised types (`Champion`, `Item`,
  `StatBlock`) so the rest of the app does not depend on Riot's field names.
- UI components get data via `useGameData()` and call `engine/` functions for numbers.
- Units: every percent stat is a fraction (0.25 = 25 %); only the UI multiplies by 100.
