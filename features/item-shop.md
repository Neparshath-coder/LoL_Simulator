# Feature: Item shop (item picker with stat filters)

> Status: implemented

## Purpose

The build calculator's item picker is laid out like the in-game shop:

```
┌──────────────────────────────────────────────────────────────────────┐
│ [Search items…]                                 N items     [Close]  │
├────────┬───────────────────────────────────────┬─────────────────────┤
│ Stats  │ Starter                               │ Selected item       │
│ [⚔]    │  ▢ ▢ ▢                                │  icon, name, cost   │
│ [✦]    │ Boots                                 │  stats              │
│ [»]    │  ▢ ▢ ▢ ▢                              │  passive text       │
│ …      │ Basic / Epic / Legendary / …          │  "matched in        │
│ Search │  ▢ ▢ ▢ ▢ ▢ ▢ ▢                        │   passive" note     │
│ in: …  │                                       │  [Add to build]     │
│ [Clear]│                                       │                     │
└────────┴───────────────────────────────────────┴─────────────────────┘
```

- **No top bar.** Riot publishes no recommended items per class, lane or champion, so the shop
  has no recommended/class tabs (see `BADIDEAS.md`).
- **Left sidebar**: one toggle per stat group (list below), stacked in one column; each toggle shows the stat
  **icon followed by the stat name** (the sidebar scrolls if they do not fit; below 720px they wrap in a row). The icon is the game's stat icon from Community Dragon
  (`statIconUrl(icon)`, folder `plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol/statsicon/`).
  When an icon fails to load, only the name is shown. Several toggles combine with **AND**
  (an item must match every selected stat). A scope switch picks where to look:
  *stats + passives* (default), *stats only*, *passives only*. "Clear" resets the toggles.
- The sidebar is the shared component `src/components/StatFilterSidebar.tsx` (toggles, scope
  switch, Clear, icon fallback); the Items page uses the same component next to its table (see
  `item-stats.md` → UI). Filter state (selected groups, scope) lives in the page using it.
- **Fixed size**: the shop window has a fixed width and height (`min(1100px, 100%)` wide,
  `90vh` high), so it does not grow or shrink while filtering, searching or selecting; the
  sidebar, grid and details pane scroll on their own.
- **Grid**: matching items grouped by tier (Starter, Boots, Basic, Epic, Legendary, Consumables),
  icon + cost. The normal item slots get no consumables (see `build-calculator.md`); the
  Consumables section shows up only in the elixir slot's picker. An item that matched a selected stat **only through its passive** gets
  a small "P" badge (only meaningful when stats are searched too, so it is not shown with the
  *passives only* scope).
- **Details pane**: click an item to see name, cost, its `<stats>` lines, passive text (plain
  text, tags stripped) and which selected stats matched in the passive (the matching sentence
  as it appears in the passive text, not the ratio-stripped version). "Add to build" (or a
  double-click on the icon, or Enter in the search box for the best match) puts it in the slot.
- **Search** is fuzzy (typos, initials, Data Dragon `colloq` aliases such as "ie" / "bork"), see `search.md`.
- On narrow screens (< 720px) the sidebar becomes a wrapping row above the grid and the details
  pane moves below it.

The existing rules still apply: the build calculator passes only the items the current role may
pick (and only boots for the Bot role's boots slot), see `roles.md`. Escape and a backdrop click close.
Items blocked by the item rules (already in the build, second pair of boots, percent
penetration limit, exclusive passives, one support item, one starter item, with Cull and Dark Seal exempt; see `build-calculator.md` → "Item rules") stay visible but greyed out: they can
be selected to read the details pane (which shows the reason), but not added; Enter picks the
**best-matching pickable** item (highest search score, ties in display order; see `search.md`).

## Engine (`src/engine/itemFilters.ts`, pure, tested)

### Stat groups (sidebar)

Each group matches an item's **stats** if a listed `StatBlock` key is non-zero or the item
has a listed Data Dragon tag. It matches the **passive** if the passive text contains one of
its keywords (whole words; case-insensitive, except keywords of 2 letters or less such as
"AD"/"AP", which are case-sensitive; a hyphen counts as part of a word, so "non-AD" does not match AD). Matching is done per sentence; the matching sentence is
the snippet shown in the details pane. "Clear" resets only the stat toggles, not the scope.
Enter in the search box picks the best-matching pickable item (see `search.md`).

| Group | Icon | Stat keys | DD tags | Passive keywords |
|---|---|---|---|---|
| Attack damage | `scalead` | attackDamage | Damage | attack damage, AD |
| Critical strike | `scalecrit` | critChance, critDamage | CriticalStrike | critical strike, crit |
| Attack speed | `scaleas` | bonusAttackSpeed | AttackSpeed | attack speed |
| On-hit | `onhit` | — | OnHit | on-hit |
| Armor penetration | `scaleapen` | lethality, armorPenPercent | ArmorPenetration | lethality, armor penetration |
| Ability power | `scaleap` | abilityPower | SpellDamage | ability power, AP |
| Mana & regen | `scalemana` | mana, manaRegen, baseManaRegenPercent | Mana, ManaRegen | mana |
| Magic penetration | `scalempen` | magicPenFlat, magicPenPercent | MagicPenetration | magic penetration |
| Health & regen | `scalehealth` | hp, hpRegen, baseHpRegenPercent | Health, HealthRegen | health, health regen |
| Armor | `scalearmor` | armor | Armor | armor |
| Magic resist | `scalemr` | magicResist | SpellBlock | magic resist |
| Ability haste | `scaleah` | abilityHaste, basicAbilityHaste, ultimateAbilityHaste | AbilityHaste, CooldownReduction | ability haste |
| Move speed | `scalems` | moveSpeed, moveSpeedPercent | Boots, NonbootsMovement | move speed, movement speed |
| Life steal & vamp | `scalels` | lifeSteal, omnivamp | LifeSteal, SpellVamp | life steal, omnivamp, physical vamp |
| Heal & shield power | `scalehealshield` | healShieldPower | — | heal and shield power |
| Tenacity | `scaletenacity` | tenacity | Tenacity | tenacity |

### Passive text

Passive text = the item description with the `<stats>…</stats>` block removed, turned into
plain text. Before keyword matching, **ratio expressions are ignored**: text in parentheses
(`(+ 50% bonus AD)`) and "N% … <stat>" phrases directly after "equal to" / "plus" are
stripped, so a damage ratio such as "deals damage equal to 10% bonus Attack Damage" does not
count as giving Attack damage. "armor penetration" does not count as Armor, "magic
penetration" does not count as Magic resist, "health regen" / "mana regen" still count as their
groups. Mentions of an enemy's stat are ignored too: a keyword directly after "target's",
"enemy's", "enemies'", "their" or "the target's" does not count (e.g. Kraken Slayer's
"target's missing Health"). A list of stat names joined by "and", "or" or commas after such a prefix
is skipped as a whole ("the target's Armor and Magic Resist" matches neither); a stat named later
in the sentence still counts. This is a text heuristic: a passive that only mentions a stat (e.g. "reduces the
target's Armor") can still match; the details pane shows the matching sentence so the user can
judge.

### Tiers (grid sections)

From the item graph and tags: **Consumables** (tags Consumable or Trinket) →
**Boots** (tag Boots) → **Legendary** (fully stacked tear items, `transformsFrom` set; they have no `from`) →
**Starter** (no `from`, no `into`, tag Lane or Jungle) →
**Basic** (no `from`) → **Epic** (has `from` and `into`) → **Legendary** (has `from`, no `into`).
The first rule that fits wins. The details pane of a fully stacked tear item shows
"Fully stacked {base item} (transforms at 360 max mana)".
Sections are shown in the order Starter, Boots, Basic, Epic,
Legendary, Consumables; items inside a section sort by cost, then name.
