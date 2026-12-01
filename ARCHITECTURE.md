# Architecture

> Status: **implemented (MVP)**.

## Overview

A static single-page app. All data is fetched from Riot Data Dragon in the browser,
all stat math runs client-side.

```
Data Dragon CDN ──► src/data (fetch + normalise + cache) ──► src/engine (pure math) ──► src/components / src/pages (React UI)
```

## Folder structure

```
LoL_Simulator/
├── CLAUDE.md, TODO.md, BADIDEAS.md, ARCHITECTURE.md, README.md
├── features/                 # one .md per bigger feature
├── index.html, package.json, tsconfig.json, vite.config.ts
└── src/
    ├── main.tsx              # React entry
    ├── App.tsx               # hash router (#/champions[/Id], #/items, #/build), nav, loading/error gate
    ├── styles.css            # single dark-friendly stylesheet
    ├── types.ts              # shared types: StatBlock, Champion, Item (units documented there)
    ├── data/
    │   ├── api.ts            # fetch versions/champion/item JSON, image URLs, loadGameData()
    │   ├── normalize.ts      # raw Data Dragon -> Champion/Item, item filtering + de-duplication
    │   ├── cache.ts          # localStorage cache keyed by version (all access in try/catch)
    │   └── useGameData.tsx   # <GameDataProvider> + useGameData() hook
    ├── engine/               # pure functions, no React / fetch; *.test.ts next to the code
    │   ├── stats.ts          # STAT_KEYS, emptyStats, addStats
    │   ├── champion.ts       # levelFactor, statAtLevel, attackSpeed (cap 2.5), championStatsAtLevel
    │   ├── items.ts          # sumItemStats, totalGold
    │   ├── itemParser.ts     # <stats> description parsing, Data Dragon stats mapping, merge
    │   ├── goldValues.ts     # gold per stat (ordered pure + residual reference items), fallback report, gold efficiency
    │   ├── derived.ts        # effective HP, damage reduction, auto-attack DPS
    │   ├── moveSpeed.ts      # move speed soft caps
    │   ├── build.ts          # calculateBuild(champion, level, items)
    │   └── fixtures.ts       # small hand-written test fixtures
    ├── components/           # statMeta.ts (stat labels/formatting), ItemPicker, LevelSlider, Status, ErrorBoundary
    └── pages/                # Champions, Items, BuildCalculator
```

## Layer rules

- `engine/` imports nothing from React or `data/` — only shared types from `src/types.ts`.
- `data/` turns raw Data Dragon JSON into our own normalised types (`Champion`, `Item`,
  `StatBlock`) so the rest of the app does not depend on Riot's field names.
- UI components get data via `useGameData()` and call `engine/` functions for numbers.
- Units: every percent stat is a fraction (0.25 = 25 %); only the UI multiplies by 100.
