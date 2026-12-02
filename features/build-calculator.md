# Feature: Build calculator

> Status: implemented

## Purpose

Pick a champion, a level, up to 6 items and a rune page and see the final theoretical stats.

The build calculator is the core of the site: it is the home page (`#/build`, also used for
an empty or unknown hash) and the first nav link, followed by Champions and Items, which
support it.

## How it works

1. User selects a champion via a champion picker window (`ChampionPicker`, like the item
   picker: search by name, role filter on the Data Dragon class tags as a row of
   buttons styled like the lane role buttons: an "All" text button + one icon button per class
   (Community Dragon class icons via `classIconUrl(tag)` in `src/data/api.ts`
   (`.../rcp-fe-lol-champion-details/global/default/role-icon-{tag}.png`); a button falls back
   to the class name as text if its icon fails to load), a grid of portraits with
   name and roles; Enter picks the first match, Tab also picks the first match once a
   search has been typed (with an empty search, Tab keeps moving focus as normal; Shift+Tab
   is never captured), Escape/backdrop closes; the selection is
   stored by champion id), a **role** (a row of role icon buttons, see `roles.md`) and a level (slider 1–18, 1–20 with the Top role).
2. User fills up to 6 item slots (plus a 7th boots-only slot with the Bot role) via an item shop modal laid out like the in-game shop (search, stat filter icons on the left that also search item passives, details pane; see `item-shop.md`; items locked to another role are hidden, see `roles.md`). Slots can be
   cleared. Duplicates are allowed except for items Data Dragon marks as unique (MVP: allow all).
   The fully stacked tear items (Muramana, Seraph's Embrace, Fimbulwinter, Diadem of Songs) are offered next
   to their base items (Legendary section), see `data-loading.md`.
   Consumables (tag `Consumable`: Health Potion, Refillable Potion, Control Ward, elixirs) are
   **not** offered in the item slots.
   **Elixir slot**: one extra slot after the item slots, always shown, that holds at most one
   elixir (an elixir is an active buff, not an inventory item, and only one can be active in the
   game). Its picker is the same item shop modal with only the elixirs (items tagged `Consumable`
   whose name starts with "Elixir"). The chosen elixir is passed to the calculation with the
   items, so its effect appears as a situational line with a checkbox (see `item-effects.md`),
   and its cost counts in the build's total gold. It can be cleared like an item slot.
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
   plus an extra row with final attack speed (attacks/s, `base AS + ratio × bonus AS`, capped at 2.5) and a derived-metrics panel (EHP physical/magic, damage reduction, AA DPS) and the build's total gold.
   When ability self-buffs are checked, **From abilities** and **Total (with abilities)** columns are added.
7. Abilities: `AbilityBuildPanel` + `AbilityList` below the derived metrics — manual rank per slot with non-blocking warnings, target armor / MR / max HP / current HP % (Custom) or an enemy as target, buff stacks, every ability evaluated for the build (cooldown after haste, DPS, DPS while active, damage after resistances) and self-buff checkboxes. See `abilities.md`.
   Output (6) and abilities (7) sit in one collapsible **Stats and abilities** section (`<details>`, open by default).
   Its open state lives in the page, so it is shared across the You / Enemy tabs; collapse it to see the matchup section directly.
8. Enemies: up to 5 enemy setups in tabs (You / Enemy 1–5), each edited with the same editor, and a matchup section with damage and effective HP both ways. See `enemies.md`.

## Not included yet

Item passives, uniqueness rules, boots limit, numeric rune effects other than stat shards and the stacking runes in `stacks.md` — see `TODO.md`.
