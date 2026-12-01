# Feature: Build calculator

> Status: implemented

## Purpose

Pick a champion, a level and up to 6 items and see the final theoretical stats.

## How it works

1. User selects a champion (text input with a name datalist) and a level (slider 1–18).
2. User fills up to 6 item slots via an item picker modal (search + tag filter). Slots can be
   cleared. Duplicates are allowed except for items Data Dragon marks as unique (MVP: allow all).
3. Calculation (`src/engine/build.ts`):
   - champion stats at level → `championStatsAtLevel(champion, level)`
   - item stats summed → `sumItemStats(items)`
   - final = champion + items, with attack speed handled as percentage bonus and
     percentage move speed applied after flat move speed:
     `MS = softCap((baseMS + flatMS) × (1 + percentMS))` with the soft caps from `src/engine/moveSpeed.ts` (raw ≤ 415 → raw; 415–490 → 415 + (raw−415)×0.8; > 490 → 475 + (raw−490)×0.5; the raw value is shown when capped); regen = `baseRegen × (1 + baseRegenPercent) + flatRegen`
   - derived metrics from `derived-metrics.md`
4. Output: table with columns **Base (level)**, **From items**, **Total** for every stat,
   plus an extra row with final attack speed (attacks/s, capped at 2.5, approximation) and a derived-metrics panel (EHP physical/magic, damage reduction, AA DPS) and the build's total gold.

## Not included yet

Item passives, uniqueness rules, boots limit, runes — see `TODO.md`.
