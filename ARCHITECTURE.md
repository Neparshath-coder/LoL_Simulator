# Architecture

> Status: **implemented (MVP)**.

## Overview

A static single-page app. All data is fetched from Riot Data Dragon in the browser,
all stat math runs client-side.

```
Data Dragon CDN (+ Community Dragon ability numbers, AD growth and AS ratio, lazy per champion; stat shard values from perks.json, in the background) ──► src/data (fetch + normalise + cache) ──► src/engine (pure math) ──► src/components / src/pages (React UI)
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
    │   ├── normalize.ts      # raw Data Dragon -> Champion/Item/RuneTree, item filtering + de-duplication (plus fully stacked tear items via transformsFromTear), item roleLock, item search aliases from `colloq`, role quest data (normalizeRoleQuests)
    │   ├── cache.ts          # localStorage cache keyed by version (all access in try/catch), isUsableSnapshot check, withDefaultStats fills missing item stat keys
    │   ├── useGameData.tsx   # <GameDataProvider> + useGameData() hook
    │   ├── abilities.ts      # per-champion ability load (DD champion/{Id}.json + Community Dragon bin, patch folder -> latest fallback; also the root character record's AD per level + AS ratio as stat overrides), useChampionAbilities hook
    │   ├── patch.ts          # patchFolderOf(version): Data Dragon version -> Community Dragon major.minor folder
    │   ├── shards.ts         # loadShardData(version): Community Dragon perks.json -> ShardData (patch folder -> latest fallback, localStorage cache, constants as fallback)
    │   ├── useSetupComputed.ts # per build setup: champion merged with the Community Dragon stat overrides, calculateBuild + abilities + buff contribution + combat stats / matchup side (called 6× by the build page: you + 5 enemy slots)
│   └── abilityCache.ts   # localStorage cache of normalised abilities (lolsim:abilities:p{PARSER_VERSION}:{version}:{id}, latest fallback not cached)
    ├── engine/               # pure functions, no React / fetch; *.test.ts next to the code
    │   ├── stats.ts          # STAT_KEYS, emptyStats, addStats
    │   ├── champion.ts       # levelFactor, statAtLevel, attackSpeed (cap 2.5), championStatsAtLevel
    │   ├── items.ts          # sumItemStats, totalGold
    │   ├── itemRules.ts      # pick rules across slots: no duplicates, one boots, penetration groups, exclusive passives, one support item, one starter; blocked-pick reason
    │   ├── itemParser.ts     # <stats> description parsing, Data Dragon stats mapping, merge
    │   ├── goldValues.ts     # gold per stat (ordered pure + residual reference items), fallback report, gold efficiency (also with item-only passive stats)
    │   ├── derived.ts        # effective HP, damage reduction, auto-attack DPS
    │   ├── moveSpeed.ts      # move speed before caps (moveSpeedBeforeCaps, Celerity effectiveness) and soft caps (applyMoveSpeedSoftCap and its inverse removeMoveSpeedSoftCap)
    │   ├── runes.ts          # STAT_SHARDS rows, ShardValues + parseShardValues (perks.json) + FALLBACK_SHARD_VALUES, RunePage, shardStats, adaptiveType, selection helpers, validity, plainText
    │   ├── runeEffects.ts    # permanent rune stats parsed from longDesc (Transcendence, Celerity, Jack of All Trades), distinctItemStats, runeNotes
    │   ├── runeText.ts       # rune longDesc -> plain coloured lines (tag -> stat colour kind), level ranges and AD/AP/health ratios resolved for the build
    │   ├── roles.ts          # Role, ROLES, quest completed flag (isQuestRewardItem, questBlockReason, hasBotBootsSlot), maxLevelForRole (Top quest: 20), canUseItem, rearrangeSlotsForRole, roleStats (Mid bonus AD/AP, Jungle MS), parseMidBonusPercent
    │   ├── stacks.ts         # StackInputs (kills/assists/rune stacks/rune conditions), rune/item text parsers, situational runes (Absolute Focus, Conditioning, …), champion passive constants, stackStats
    │   ├── onHit.ts          # item on-hit damage per auto attack (Recurve, Nashor's, BotRK, Kraken, …), Guinsoo Phantom Hit, Spellblade proc; uses itemEffects constants/parsers
    │   ├── itemEffects.ts    # item passives/actives: permanent stats, situational stats, shields, heals, extras (amps, cooldown progression, defender damage reductions, enemy debuffs), Rod of Ages level-up, item-only passive stats for the Items page; DD text parsers + wiki constants
    │   ├── itemFilters.ts    # item shop: stat groups (stats + passive text, icon per group), tiers, fuzzy name filter
    │   ├── itemAliases.ts    # EXTRA_ITEM_ALIASES (community item abbreviations missing from DD colloq), itemSearchAliases
    │   ├── fuzzySearch.ts    # fuzzy name search (typos, initials, aliases) used by every search box, see features/search.md
    │   ├── abilityFormula.ts # Community Dragon formula parts -> ValueExpr, mStat mapping
    │   ├── abilityTooltip.ts # tooltip placeholders with wrapping tag and nearby words
    │   ├── abilityClassify.ts# value kind, damage type, CC type, buff stat, amp / passive-effect roles (heuristics)
    │   ├── abilityParser.ts  # buildChampionAbilities (PARSER_VERSION): forms, Aphelios weapons, costs, charges, values, derived totals
    │   ├── abilities.ts      # evaluate values, cooldown after haste, effectiveCooldown (charges), DPS, DPS while active, damage after resists, rank warnings, buff stats
    │   ├── abilityFixtures.ts# trimmed real DD/CDragon excerpts for tests
    │   ├── abilityView.ts    # ability display rows: wiki-style per-rank strings, scalings, build-evaluated values, slot grouping
    │   ├── abilityBuffs.ts   # checked ability self-buffs -> "From abilities" column (MS soft caps, AS cap)
    │   ├── buildSetup.ts     # BuildSetup (one build: champion, level, role, items, elixir, runes, stacks, item inputs, ranks, buffs, ability target) + pure transitions (role change, item pick, add/remove enemy, target resolve)
    │   ├── matchup.ts        # combat stats (situational + ability buffs), EHP against an attacker's penetration and debuffs, AA (with defender damage reductions) and ability damage against a defender, matchup(a, b) both ways
    │   ├── build.ts          # calculateBuild(champion, level, items, runePage?, stacks?, role?, itemEffects?)
    │   └── fixtures.ts       # small hand-written test fixtures
    ├── components/           # statMeta.ts (stat labels/formatting/colour kinds), ChampionPicker, ItemPicker (in-game-shop layout, see features/item-shop.md), StatFilterSidebar (stat group toggles + scope switch, shared by ItemPicker and the Items page), RolePicker, RunePagePicker, StacksPanel, ItemEffectsPanel, AbilityList (abilities on both pages), AbilityBuildPanel (ranks / target (custom or a setup) / buff stacks), BuildEditor (full editor for one build setup, used for you and each enemy), MatchupPanel (one card per enemy, see features/enemies.md), NumberField (number input keeping typed text), LevelSlider, Status, ErrorBoundary
    └── pages/                # Champions, Items, BuildCalculator (you + up to 5 enemy setups in tabs, editor, matchups)
```

## Layer rules

- `engine/` imports nothing from React or `data/` — only shared types from `src/types.ts`.
- `data/` turns raw Data Dragon JSON into our own normalised types (`Champion`, `Item`,
  `StatBlock`) so the rest of the app does not depend on Riot's field names.
- UI components get data via `useGameData()` and call `engine/` functions for numbers.
- Units: every percent stat is a fraction (0.25 = 25 %); only the UI multiplies by 100.
