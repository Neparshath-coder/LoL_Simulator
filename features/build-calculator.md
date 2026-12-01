# Feature: Build calculator

> Status: implemented

## Purpose

Pick a champion, a level, up to 6 items and a rune page and see the final theoretical stats.

## How it works

1. User selects a champion (text input with a name datalist), a **role** (see `roles.md`) and a level (slider 1–18, 1–20 with the Top role).
2. User fills up to 6 item slots (plus a 7th boots-only slot with the Bot role) via an item picker modal (search + tag filter; items locked to another role are hidden, see `roles.md`). Slots can be
   cleared. Duplicates are allowed except for items Data Dragon marks as unique (MVP: allow all).
3. Calculation (`src/engine/build.ts`):
   - champion stats at level → `championStatsAtLevel(champion, level)`
   - item stats summed → `sumItemStats(items)`
   - rune stat shards → `shardStats(...)` and flat stat runes (Revitalize) → `flatRuneStats(...)` (see `runes.md`); other runes are display-only
   - final = champion + items + rune shards, with attack speed handled as percentage bonus and
     percentage move speed applied after flat move speed:
     `MS = softCap((baseMS + flatMS) × (1 + percentMS))` with the soft caps from `src/engine/moveSpeed.ts` (raw ≤ 415 → raw; 415–490 → 415 + (raw−415)×0.8; > 490 → 475 + (raw−490)×0.5; the raw value is shown when capped); regen = `baseRegen × (1 + baseRegenPercent) + flatRegen`
   - role reward stats → `roleStats(...)` (Mid bonus AD/AP, Jungle MS), applied last, see `roles.md`
   - derived metrics from `derived-metrics.md`
4. Rune page: picked with `RunePagePicker` (primary tree + keystone + 3 runes, secondary tree + 2 runes, 3 stat shards), see `runes.md`.
5. Stacks: `StacksPanel` with a game time slider, kills, assists, out of combat and one slider per stacking rune (e.g. Conqueror). Gathering Storm reads the game time. Kill-based runes (Relentless Hunter, Ultimate Hunter, Grisly Mementos), items (Mejai's, Dark Seal, Hubris, Gluttonous Greaves) and champion passives (Rengar, Veigar, Bel'Veth, Swain) read the kill input. See `stacks.md`.
6. Output: table with columns **Base (level)**, **From items**, **From runes** (only when a rune stat is non-zero), **From stacks** (only when non-zero), **From role** (only when non-zero), **Total** for every stat,
   plus an extra row with final attack speed (attacks/s, capped at 2.5, approximation) and a derived-metrics panel (EHP physical/magic, damage reduction, AA DPS) and the build's total gold.

## Not included yet

Item passives, uniqueness rules, boots limit, numeric rune effects other than stat shards and the stacking runes in `stacks.md` — see `TODO.md`.
