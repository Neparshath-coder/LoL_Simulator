# Feature: Build calculator

> Status: implemented

## Purpose

Pick a champion, a level, up to 6 items and a rune page and see the final theoretical stats.

The build calculator is the core of the site: it is the home page (`#/build`, also used for
an empty or unknown hash) and the first nav link, followed by Champions and Items, which
support it.

## How it works

1. User selects a champion via a champion picker window (`ChampionPicker`, like the item
   picker: fuzzy search by name (typos, initials, champion id; best match first, see `search.md`), role filter on the Data Dragon class tags as a row of
   buttons styled like the lane role buttons: an "All" text button + one icon button per class
   (Community Dragon class icons via `classIconUrl(tag)` in `src/data/api.ts`
   (`.../rcp-fe-lol-champion-details/global/default/role-icon-{tag}.png`); a button falls back
   to the class name as text if its icon fails to load), a grid of portraits with
   name and roles; Enter picks the first match, Tab also picks the first match once a
   search has been typed (with an empty search, Tab keeps moving focus as normal; Shift+Tab
   is never captured), Escape/backdrop closes; the selection is
   stored by champion id), a **role** (a row of role icon buttons, see `roles.md`) and a level (slider 1–18, 1–20 with the Top role).
2. User fills up to 6 item slots (plus a 7th boots-only slot with the Bot role) via an item shop modal laid out like the in-game shop (search, stat filter icons on the left that also search item passives, details pane; see `item-shop.md`; items locked to another role are hidden, see `roles.md`). Slots can be
   cleared. **Item rules** (see "Item rules" below): no item twice, one pair of boots, one percent
   armor and one percent magic penetration item, one item per exclusive passive (Lifeline, Hydra, …), one support item, one starter item.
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
   - rune stat shards → `shardStats(...)`, flat stat runes (Revitalize) → `flatRuneStats(...)` and permanent rune effects (Transcendence, Celerity, Jack of All Trades) → `permanentRuneStats(...)` (see `runes.md`); situational runes are in the stacks step; other runes are display-only
   - final = champion + items + rune shards, with attack speed handled as percentage bonus and
     percentage move speed applied after flat move speed:
     `MS = softCap((baseMS + flatMS) × (1 + percentMS))` with the soft caps from `src/engine/moveSpeed.ts` (raw ≤ 415 → raw; 415–490 → 415 + (raw−415)×0.8; > 490 → 475 + (raw−490)×0.5; the raw value is shown when capped); regen = `baseRegen × (1 + baseRegenPercent) + flatRegen`
   - role reward stats → `roleStats(...)` (Mid bonus AD/AP, Jungle MS), applied last, see `roles.md`
   - derived metrics from `derived-metrics.md`
4. Rune page: picked with `RunePagePicker` (primary tree + keystone + 3 runes, secondary tree + 2 runes, 3 stat shards), see `runes.md`.
5. Stacks: `StacksPanel` with a game time slider, kills, assists, out of combat and one slider per stacking rune (e.g. Conqueror). Gathering Storm reads the game time. Kill-based runes (Relentless Hunter, Ultimate Hunter, Grisly Mementos), items (Mejai's, Dark Seal, Hubris, Gluttonous Greaves) and champion passives (Rengar, Veigar, Bel'Veth, Swain) read the kill input. See `stacks.md`.
6. Output: table with columns **Base (level)**, **From items**, **From runes** (only when a rune stat is non-zero), **From stacks** (only when non-zero), **From role** (only when non-zero), **Total** for every stat,
   plus an extra row with final attack speed (attacks/s, `base AS + ratio × bonus AS`, capped at 2.5) and a derived-metrics panel (EHP physical/magic, damage reduction, AA DPS) and the build's total gold.
   Below it an **On-hit** list (item on-hit lines, AA DPS with on-hit against the Custom ability target)
   and the Spellblade proc, see `item-effects.md`, *On-hit damage*.
   When ability self-buffs are checked, **From abilities** and **Total (with abilities)** columns are added.
7. Abilities: `AbilityBuildPanel` + `AbilityList` below the derived metrics — manual rank per slot with non-blocking warnings, target armor / MR / max HP / current HP % (Custom) or an enemy as target, buff stacks, every ability evaluated for the build (cooldown after haste, DPS, DPS while active, damage after resistances) and self-buff checkboxes. See `abilities.md`.
   Output (6) and abilities (7) sit in one collapsible **Stats and abilities** section (`<details>`, open by default).
   Its open state lives in the page, so it is shared across the You / Enemy tabs; collapse it to see the matchup section directly.
8. Enemies: up to 5 enemy setups in tabs (You / Enemy 1–5), each edited with the same editor, and a matchup section with damage and effective HP both ways. See `enemies.md`.

## Item rules (`src/engine/itemRules.ts`, pure, tested)

Data Dragon has no uniqueness flags (no `group` field, no "Limited to" text), so the rules are
derived from item ids, tags and description text. `pickBlockReason(candidate, slots, slot)` checks
the candidate against every **other** slot of the same setup and returns the first reason:

1. **Already in your build**: the same item is in another slot. Identity is
   `transformsFrom ?? id`, so Muramana counts as Manamune and Seraph's Embrace as Archangel's
   Staff. Applies to every item (owner decision: "grey out if an item is already bought"),
   components included.
2. **One pair of boots**: at most one item tagged `Boots`, across all slots including the Bot
   role's boots slot.
3. **Penetration groups**: see below.
4. **Exclusive passives**: at most one item per exclusive passive name. Names are read from the
   `<passive>` and `<active>` tags of the description. The list of exclusive names (owner
   decision, a game rule, not patch numbers) is a constant in `itemRules.ts`:
   Lifeline, Annul, Cleave (the Hydra items), Time Stop (Stasis: Zhonya's Hourglass, Seeker's
   Armguard), Quicksilver (Quicksilver Sash, Mercurial Scimitar), Spellblade, Manaflow, Glory,
   Eternity, Momentum (no item has it in 16.23), Immolate, Jungle Companions, Thorns, Grievous
   Wounds. Blight (Void Staff, Cryptbloom, Blighting Jewel) has no named passive; the magic
   penetration group already makes those items exclusive.
   Not exclusive: Awe (needed for the tear exception), Helping Hand (so a Doran's item + Tear
   is allowed; two Doran's items are blocked by the starter rule 6),
   Harmony (covered by rule 1) and the tier 3 boots passives (covered by rule 2).
   **Tear exception** (owner decision): a second Manaflow item may be bought once the tear item
   is completed. This follows from the data: the fully stacked items (Muramana, Seraph's
   Embrace, Fimbulwinter, Diadem of Songs) no longer have Manaflow, so Muramana + Archangel's
   Staff is allowed, while Manamune + Archangel's Staff or Tear + Manamune is blocked.
5. **One support item**: at most one item with `roleLock = 'support'` (World Atlas and its
   upgrades, see `roles.md`). The bare `GoldPer` tag is not used because Stormsurge has it too.
6. **One starter item** (owner decision): a starter has no components (`from` empty), the tag
   `Lane` or `Jungle`, and every item it builds into is made only from it. Patch 16.23: Doran's
   Shield / Blade / Ring / Bow / Helm, Dark Seal, Cull, the jungle pets, World Atlas. Long Sword
   is not a starter (it builds into items with other components).
   **Exempt starters** (owner decision, by name in `STARTER_RULE_EXEMPT` in `itemRules.ts`,
   because Data Dragon has no field that separates them): **Cull** and **Dark Seal** never count
   for this rule, so Doran's + Dark Seal, Doran's + Cull and Cull + Dark Seal are allowed. Cull
   twice is still blocked by rule 1, and Dark Seal + Mejai's Soulstealer by the Glory passive.

### Penetration groups

Owner decision: percent penetration from two items is never combined. Instead a build may hold
**at most one item per penetration group**:

- **armor**: the item has `armorPenPercent > 0`, or its passive text grants
  "N% Armor Penetration", or it reduces the target's Armor by a percent
  ("reduces the target's Armor by 6%"). Patch 16.23: Last Whisper, Lord Dominik's Regards,
  Mortal Reminder, Serylda's Grudge, Black Cleaver, Terminus.
- **magic**: the item has `magicPenPercent > 0`, or its passive text grants
  "N% … Magic Penetration" (Terminus: "10% Armor Penetration and Magic Penetration"), or it
  reduces Magic Resist by a percent. Patch 16.23: Blighting Jewel, Void Staff, Cryptbloom,
  Bloodletter's Curse, Terminus.
- An item can be in both groups (Terminus); it then blocks both.
- **Boots never count** (tag `Boots`), so Spellslinger's Shoes (8 % magic pen) can be combined
  with Void Staff. Flat penetration (lethality, flat magic pen) never counts.
- Groups are derived from the Data Dragon stats and description text, never from item ids
  (rule 2). A percent "Armor by N%" without a reduction verb (e.g. "increase your armor by 20%")
  does not count.
- Black Cleaver and Bloodletter's Curse are resist **reduction** in the game (a stacking debuff
  on the target), not penetration; they count as penetration items here by owner decision.
  Their real behaviour (stacks build up over a fight, teammates' shred) is in `TODO.md`.

### Enforcement

In the item shop, an item blocked by any rule above is greyed out and cannot be picked (button disabled, double-click and Enter
skip it); its tooltip and the details pane say why, e.g. "Only one armor penetration item per
build (you have Lord Dominik's Regards)" or "Only one Lifeline item per build (you have
Sterak's Gage)". Replacing the conflicting item in its own slot is
allowed. `pickSetupItem` applies the same rule and leaves the setup unchanged for a blocked
pick. The elixir slot is not affected. Each setup (you and every enemy) is checked on its own.

## Not included yet

Item passives not listed in `item-effects.md`, and fight-only rune effects (damage, heals, shields; see `runes.md` and `BADIDEAS.md`) — see `TODO.md`.
