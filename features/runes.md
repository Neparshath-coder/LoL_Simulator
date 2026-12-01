# Feature: Runes (rune page in the build calculator)

> Status: implemented

## Purpose

Let the user pick a full rune page in the build calculator, the way they would in the client:
primary tree with a keystone and 3 runes, a secondary tree with 2 runes, and 3 stat shards.
Stat shards change the computed stats. All other runes are shown with their icon and
description but are **not modelled** numerically (the same as item passives).

## Data

### Rune trees: from Data Dragon

`https://ddragon.leagueoflegends.com/cdn/{version}/data/en_US/runesReforged.json`

- The top level is an array of 5 trees (Domination, Inspiration, Precision, Resolve, Sorcery).
- Tree: `{ id, key, icon, name, slots }`. `slots` holds 4 entries of the form `{ runes: Rune[] }`.
- Rune: `{ id, key, icon, name, shortDesc, longDesc }`. Descriptions are HTML with custom tags
  such as `<lol-uikit-tooltipped-keyword>`.
- There is no keystone flag: **slot 0 of every tree is the keystone row** (by position).
- Icon URL: `https://ddragon.leagueoflegends.com/cdn/img/{icon}` (no version in the path).

`normalizeRuneTrees(raw)` in `src/data/normalize.ts` turns this into
`RuneTree { id, key, name, icon, slots: Rune[][] }` and
`Rune { id, key, name, icon, shortDesc, longDesc }`. It keeps the file order and skips trees
or slots with a broken shape. It is loaded together with champions and items
(see `data-loading.md`). If the runes file fails to load, the rest of the app still works and the picker says that runes are unavailable.

### Stat shards: formula constants (documented exception)

Data Dragon has **no stat shard data**. The shard values therefore live in
`src/engine/runes.ts` as constants. This is the only patch number that is hard-coded,
because no public data source provides it. Values come from the League wiki
("last updated V26.06"; the last shard change was V25.22):

| Row | Shard | Effect |
|-----|-------|--------|
| Offense | Adaptive Force | 5.4 bonus AD **or** 9 AP |
| Offense | Attack Speed | +10 % bonus attack speed (`bonusAttackSpeed` 0.10) |
| Offense | Ability Haste | +8 ability haste |
| Flex | Adaptive Force | 5.4 bonus AD **or** 9 AP |
| Flex | Move Speed | +2.5 % move speed (`moveSpeedPercent` 0.025) |
| Flex | Health Scaling | 10 – 200 bonus HP, based on level |
| Defense | Health | +65 HP |
| Defense | Tenacity and Slow Resist | +15 % tenacity (`tenacity` 0.15; slow resist is not a stat we model) |
| Defense | Health Scaling | 10 – 200 bonus HP, based on level |

If a patch changes a shard, update the `STAT_SHARDS` constant and this table.

## Engine (`src/engine/runes.ts`, pure, unit-tested)

- `STAT_SHARDS`: the 3 rows. Each row is an array of `{ id, name, description, icon }` with
  string ids such as `adaptive`, `attackSpeed`, `abilityHaste`, `moveSpeed`, `healthScaling`,
  `health` and `tenacity`. `icon` is the Data Dragon image path (no version), used with the
  same base URL as rune icons (`https://ddragon.leagueoflegends.com/cdn/img/{icon}`):

  | Shard id | `icon` |
  |---|---|
  | `adaptive` | `perk-images/StatMods/StatModsAdaptiveForceIcon.png` |
  | `attackSpeed` | `perk-images/StatMods/StatModsAttackSpeedIcon.png` |
  | `abilityHaste` | `perk-images/StatMods/StatModsCDRScalingIcon.png` |
  | `moveSpeed` | `perk-images/StatMods/StatModsMovementSpeedIcon.png` |
  | `healthScaling` | `perk-images/StatMods/StatModsHealthScalingIcon.png` |
  | `health` | `perk-images/StatMods/StatModsHealthPlusIcon.png` |
  | `tenacity` | `perk-images/StatMods/StatModsTenacityIcon.png` |

- `shardAmountText(shardId, level, adaptive: 'ad' | 'ap' | null)` returns the plain-text amount the shard gives
  right now, plus its stat colour kind, e.g. `{ text: '+9 AP', kind: 'ap' }`,
  `{ text: '+5.4 AD', kind: 'ad' }`, `{ text: '+10% Attack Speed', kind: 'as' }`,
  `{ text: '+109 Health at level 9 (linear, approx.)', kind: 'health' }`. The numbers come
  from the same constants `shardStats` uses, so the two can never disagree. With
  `adaptive = null` (no champion chosen) it returns the generic text with `level` ignored:
  `+5.4 AD or +9 AP` (kind `adaptive`) and `+10 – 200 Health based on level` (kind
  `health`); fixed shards are the same either way. Unknown id → `null`.
- `RunePage` holds `primaryTreeId`, `keystoneId`, `primaryRuneIds` (3 entries, one per
  slot 1–3), `secondaryTreeId`, `secondaryRuneIds` (2 entries) and `shardIds` (3 entries, one
  per row). Every field can be `null`, meaning "not chosen yet". `emptyRunePage()` returns a
  page with nothing chosen.
- **Health Scaling** at level n: `10 + 190 × (n − 1) / 17`, so 10 at level 1 and 200 at
  level 18. The wiki only says "based on level", so the **linear** scaling is an
  **approximation** and is labelled as one in the UI.
- **Adaptive Force** resolves to AD or AP:
  - AP if the bonus AP from items is greater than the bonus AD from items.
  - AD if the bonus AD from items is greater.
  - On a tie (for example no items): AP if the champion's first tag is `Mage`, otherwise
    AD. Data Dragon does not expose the champion's real adaptive default, so the tie
    rule is an approximation.
  - It is decided once, so both adaptive shards resolve to the same type.
- `shardStats(shardIds, level, adaptive: 'ad' | 'ap')` returns a `StatBlock`.
  `adaptiveType(champion, itemStats)` returns `'ad' | 'ap'`.
- Selection helpers (pure, used by the picker): `setPrimaryTree`, `setSecondaryTree`,
  `pickPrimaryRune`, `pickSecondaryRune` and `pickShard`. Clicking a chosen rune or shard
  again clears it. `secondaryRuneIds` is stored oldest first.
- Lookups: `findRune`, `runeSlotIndex` and `hasAnyShard`. `plainText(html)` strips tags and
  decodes common entities for descriptions.
- Rune page rules: `isValidRunePage` accepts partial pages (null = not chosen);
  `isCompleteRunePage` requires every pick.
  - The secondary tree must differ from the primary tree.
  - The 2 secondary runes come from slots 1–3 of the secondary tree (keystones are not
    allowed) and from **different** slots.
  - Each primary rune belongs to its slot of the primary tree.
- **Flat stat runes** (values read from `longDesc`, identified by `key`):
  `flatRuneStats(page, trees)` returns a `StatBlock` for chosen runes that always give a
  stat. If the text cannot be read, the rune adds 0.

  | Rune (key) | Text that is read | Stat |
  |---|---|---|
  | Revitalize (`Revitalize`) | `Gain P% Heal and Shield Power` | `healShieldPower` += P / 100 |

  Revitalize's extra 10 % on targets below 40 % health depends on the situation and is not
  added.
- `calculateBuild(champion, level, items, runePage?)` adds the shard stats **plus
  `flatRuneStats`** (it needs the rune trees, passed with the stacks argument) as a separate
  `runes: StatBlock` in `BuildResult`. `total = base + items + runes`. Shard move speed %
  and bonus attack speed go into the same move-speed and attack-speed formulas as item
  stats. If `runePage` is omitted, the result is the same as before (runes are all zero).

## UI

- The `RunePagePicker` component sits below the item slots on the build calculator. It is
  collapsible.
  - Primary tree: 5 tree icons. Then the keystone row and 3 rune rows, with one choice per
    row.
  - Secondary tree: the 4 remaining tree icons, then rows 1–3. Picking a rune in a third
    row drops the oldest pick. Picking another rune in an already-used row replaces that
    pick.
  - Changing the primary tree clears the primary picks. If the new primary tree equals
    the secondary tree, the secondary picks are cleared too.
  - Stat shards: 3 rows of **icon buttons** (the shard icon only, no text label), styled
    like the rune buttons (chosen = full opacity with the accent ring). Each button has
    `aria-label` = the shard name for screen readers.
  - Hover or focus on a shard shows the same kind of popover as the runes: the shard name
    (bold), then the amount from `shardAmountText`, coloured by its stat kind. For Adaptive
    Force it names the resolved type ("+9 AP (adaptive: AP)"). Without a champion, it shows
    the generic description (`+5.4 AD or +9 AP`, `10 – 200 Health based on level`). The
    native `title` is the shard name.
  - Each rune shows its icon. Hover or focus shows a **detailed tooltip** (see below).
    All text is **plain text** (HTML tags stripped, never `dangerouslySetInnerHTML`).
- A summary of the chosen keystone (icon and name) appears next to the build's results.
- The stat table gets a **From runes** column between "From items" and "Total". The
  column is only shown when any rune stat (shards or flat stat runes) is non-zero.
- A note says: "Only stat shards, Revitalize and stacking runes (see Stacks) change the numbers; other runes are shown but not modelled."

## Detailed rune tooltips (`src/engine/runeText.ts`, pure, unit-tested)

The hover tooltip shows the rune's full `longDesc` (it holds the base values and the
scaling ratios, e.g. Electrocute "Damage: 70 - 240 (+0.1 bonus AD, +0.05 AP) damage"),
and resolves every number it can for the **current champion, level and build**.

- `descriptionLines(html)` turns the HTML into plain-text lines: `<br>` and `<li>` start a
  new line, the other tags are stripped, entities are decoded, and empty lines are dropped.
- `resolveRuneText(html, ctx)` returns `RuneTextLine[]`, where
  `RuneTextLine = { text: string; segments: { text: string; kind: StatColorKind | null }[]; notes: { text: string; kind: StatColorKind | null }[]; total: number | null }`.
  Segments and notes carry the stat colour (see `stat-colors.md`).
  `ctx = { level, total: StatBlock, base: StatBlock } | null` (null when no champion is
  chosen: the lines are returned with no notes). It finds, per line:
  - **Level ranges** `A - B` or `A-B` (numbers, optional `%` or `s` unit on either side),
    e.g. "70 - 240", "20 - 8s", "1.8-4": value at the level = `A + (B − A) × (level − 1) / 17`.
    Note: `70 - 240 → 150.0 at level 9 (linear, approx.)`. Real level tables are often not
    linear, so this is always marked approx.
  - **Ratios** `+R <stat>` or `R% <stat>` / `R% of your <stat>`, where `<stat>` is one of
    `bonus AD`, `AD`, `AP`, `bonus health`, `max health`, `health`, `bonus armor`, `armor`,
    `bonus magic resist`, `magic resist`, `bonus MR`, `MR`. A `%` ratio means R/100.
    `bonus` = total − base; `max health` / `health` = total HP. A unitless `+R` term is a
    ratio only when R < 1 (real ratios are 0.05 – 0.75); "+ 8 AP" or "+15 armor" are flat
    bonuses and are left as text. Stat names match case-insensitively and include the
    written-out forms `ability power`, `attack damage`, `bonus attack damage`,
    `bonus health`, `maximum health`. If a line has a `%` or `+` stat term that is not
    resolved, has melee/ranged alternatives (`||`), or says "increased by up to", its
    `total` is null rather than a wrong sum. A bare
    `R% health` without "of your" (e.g. "below 50% health") is a threshold, not a ratio.
    Note:
    `+0.1 bonus AD → 8.0 (0.1 × 80 bonus AD)`.
  - **Line total**: when the line has exactly one level range (or no range but one number
    directly before the first ratio, e.g. "30 (+11 damage per soul) (+0.1 bonus AD)") and at
    least one ratio, `total` = range value (or that number) + Σ ratio values; otherwise
    null. Shown as `≈ 174.0 total at level 9`.
  - Anything it does not recognise stays plain text with no note. It never throws.
- The tooltip:
  - Shows the rune name (bold), then each line, with its notes indented under it and the
    total, if any, in bold.
  - Ends with a footer: "Values for <Champion> at level N with the current build. Level
    ranges are linear (approx.)." When no champion is chosen, the footer is "Pick a
    champion to see the values."
  - Is a custom popover (not the native `title`), shown on hover and on keyboard focus,
    with a max width and wrapping text. The native `title` is kept as the plain `shortDesc`
    for screen readers.
- `RunePagePicker` gets an optional `context` prop
  (`{ championName, level, total, base, adaptive: 'ad' | 'ap' }`) from the build result;
  `adaptive` is the same `adaptiveType` the build uses.

## Not included yet

- Numeric effects of most runes (for example the Absolute Focus AP). See `TODO.md`.
  Stacking runes (Conqueror, Lethal Tempo, the Legend runes, Relentless Hunter) and Gathering Storm are modelled
  in `stacks.md`.
- Shareable rune pages in the URL.
