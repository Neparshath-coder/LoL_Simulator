# Feature: Item stats & gold efficiency

> Status: implemented

## Purpose

List every purchasable Summoner's Rift item with its full stats, cost and gold
efficiency.

## How it works

### 1. Stat extraction

Data Dragon gives stats in two places:

- `stats` object, e.g. `FlatPhysicalDamageMod`, `FlatHPPoolMod`, `PercentAttackSpeedMod`
  (fraction: 0.25 = 25%), `FlatCritChanceMod` (fraction), `FlatMagicDamageMod`,
  `FlatArmorMod`, `FlatSpellBlockMod`, `FlatMPPoolMod`, `FlatMovementSpeedMod`,
  `PercentMovementSpeedMod`, `PercentLifeStealMod`, … (`FlatHPRegenMod` is deliberately ignored: it is per second and only used by passives such as Doran's Shield)
- the `description` HTML, inside `<stats>…</stats>`, e.g.
  `<attention>20</attention> Ability Haste<br><attention>18</attention> Lethality`.

The parser strips tags, splits on `<br>`, reads `number [%] statName` pairs and maps
names to `StatBlock` keys (Ability Haste, Lethality, Armor Penetration, Magic
Penetration, Omnivamp, Heal and Shield Power, Base Mana Regen, Base Health Regen,
Tenacity, …). Description values **override** missing stats only; values in the
`stats` object win when both exist. Unknown stat names are ignored ("Adaptive Force" appears only in passive text of real SR items, e.g. Swiftmarch, so it is not a stat). Only the `<stats>` block is read, never passive/active text. A `%` in the line selects the percent form (e.g. Move Speed 4% → `moveSpeedPercent`, Magic Penetration 40% → `magicPenPercent`, "Base Health Regen 100%" → `baseHpRegenPercent`).

### 2. Gold value per stat

`src/engine/goldValues.ts`: `deriveGoldValues(items)` walks an **ordered** list of
reference items (`GOLD_REFERENCES`) in the loaded data. Each reference prices one target
stat:

- **Pure reference** (the item has only that stat): `goldPerPoint = cost / amount`.
- **Residual reference** (the cheapest component that has the stat, plus stats that are
  already valued): subtract the gold value of the other stats, then divide the rest by the
  target amount. Example: Serrated Dirk 1000 g = 20 AD + 10 lethality →
  `(1000 − 20 × 35) / 10 = 30` gold per lethality.

Order matters: pure references come first, residual ones use their values. Only stats
that already have a value are subtracted. If a reference item is missing, has none of the
stat, or the residual is ≤ 0, the fallback constant in `DEFAULT_GOLD_VALUES` is kept. The
fallbacks are formula constants only; the real values are always re-derived from the
loaded patch. Percent stats are valued per fraction unit (per 1.0). Example values from
patch 16.23.1:

| Stat | Reference item | Math | Gold value |
|------|----------------|------|-----------|
| AD | Long Sword | 350 / 10 | 35 |
| AP | Amplifying Tome | 400 / 20 | 20 |
| Armor | Cloth Armor | 300 / 15 | 20 |
| MR | Null-Magic Mantle | 400 / 20 | 20 |
| HP | Ruby Crystal | 400 / 150 | 2.67 |
| Mana | Sapphire Crystal | 300 / 300 | 1 |
| Attack speed | Dagger | 250 / 10% | 25 per 1% |
| Crit chance | Cloak of Agility | 600 / 15% | 40 per 1% |
| Move speed (flat) | Boots | 300 / 25 | 12 |
| Ability haste | Glowing Mote | 250 / 5 | 50 |
| Base HP regen % | Rejuvenation Bead | 300 / 100% | 3 per 1% |
| Base mana regen % | Faerie Charm | 200 / 50% | 4 per 1% |
| Lethality | Serrated Dirk | (1000 − 20 AD) / 10 | 30 |
| Life steal | Vampiric Scepter | (900 − 15 AD) / 7% | 53.6 per 1% |
| Armor pen % | Last Whisper | (1450 − 20 AD) / 18% | 41.7 per 1% |
| Magic pen (flat) | Sorcerer's Shoes | (1100 − 45 MS) / 12 | 46.7 |
| Magic pen % | Blighting Jewel | (1100 − 25 AP) / 13% | 46.2 per 1% |
| Omnivamp | Gluttonous Greaves | (1100 − 45 MS) / 4% | 140 per 1% |
| Heal & shield power | Forbidden Idol | (600 − 50% base mana regen) / 8% | 50 per 1% |
| Tenacity | Mercury's Treads | (1250 − 20 MR − 45 MS) / 30% | 10.3 per 1% |
| Move speed % | Rectrix | (775 − 15 AD) / 4% | 62.5 per 1% |

Rules for choosing references:

- Use the **cheapest** component that has the stat.
- **Never** use starter or support items (Doran's items, World Atlas line). They are
  deliberately over-efficient and would skew the values (e.g. Doran's Blade omnivamp).
- Upgraded boots are cheap for what they give (Berserker's Greaves are ~117% efficient
  with the values above), so values derived from boots (magic pen flat, omnivamp,
  tenacity) are slightly **underestimated**. They are the only real sources, so they are
  used anyway.

#### Out-of-date references are shown, not hidden

References are looked up by item name, so a Riot rename or rework can break one. The
engine then still uses the fallback, but reports it (`deriveGoldValuesReport(items)` →
`{ values, fallbacks, approximations }`; `deriveGoldValues(items)` returns just `values`).

`fallbacks` — the default value is used. Reasons:

- **item-missing**: no item with that name in the loaded patch (e.g. renamed or removed)
- **stat-missing**: the item exists but no longer has the stat it prices
- **non-positive**: the item costs nothing, or after subtracting the other stats nothing
  (or less) is left

`approximations` — the value *was* derived, but its residual subtracted a stat that is
itself on a fallback or approximate (transitive; `dependsOn` lists those stats). E.g.
Long Sword missing → lethality, life steal, armor pen % and move speed % are approximate.
It is also approximate when the residual subtracts a stat that **no earlier reference
derived** (its reference comes later in the list, or it has none), because then only the
default value is used; these stats are listed in `notDerived`. E.g. if a patch adds
tenacity to Serrated Dirk, lethality becomes approximate (tenacity is priced later, by
Mercury's Treads).

`outdatedStatsOf(item, report)` returns the stats an item has (non-zero) that are on a
fallback or approximate; empty means its efficiency is fully current.

The Items page shows a warning box above the table listing each affected stat, the
reference item, the reason and the patch version. The efficiency cell of every item that
has an affected stat is marked with ⚠ and a tooltip naming the stat(s). When everything
resolves, nothing extra is shown. Fix by updating `GOLD_REFERENCES` to the new item name.

Stats that stay **unvalued**: flat HP/mana regen (no Summoner's Rift item has them),
gold per 10 (support items only), crit damage, attack range.

### 3. Gold efficiency

```
statGoldValue = Σ (statValue × goldPerPoint)
efficiency    = statGoldValue / gold.total × 100%
```

Passives/actives are **not** valued, so efficiency is "stats only" and labelled so (the build calculator models passives, see `item-effects.md`). Only the stats in the table above are valued; items whose value is mostly in unvalued stats or passives show a low efficiency.

### 4. Permanent passive stats ("item alone")

Some permanent passives give stats that depend **only on the item** (not on the champion, level or
the rest of the build). `itemOnlyPassiveStats(item)` in `src/engine/itemEffects.ts` returns them as
a `StatBlock`, reusing the same Data Dragon parsers as the build calculator:

| Passive | Stats (item alone) |
|---|---|
| Doran's Shield / Doran's Ring regen (also Guardian's Horn / Orb, ARAM-only and filtered out of the list) | flat `hpRegen` / `manaRegen` (per 5 s) |
| "Gain N Basic / Ultimate / Summoner Spell Haste" (any item) | `basicAbilityHaste`, `ultimateAbilityHaste`, `summonerSpellHaste` |
| Manaflow (Tear, Archangel's, Manamune, Winter's Approach, Whispering Circlet) | `mana` + Manaflow max (fully stacked, 360) |
| Rod of Ages Timeless | max stacks × (health, mana, AP) (fully stacked) |

Everything that depends on the champion or the build (Sterak's base AD, Awe conversions, Warmog's,
Heartsteel, Rabadon's, Yun Tal melee/ranged, situational effects) is **not** included; it stays in
the build calculator only.

Items page:

- The stats cell lists passive stats after the normal stats, marked "(passive)" (fully stacked ones
  "(passive, stacked)").
- A second efficiency column **Eff. + passives** = `statGoldValue(stats + passive stats) / cost`.
  Only stats with a gold value count: mana, health, AP. Flat HP/mana regen and basic / ultimate /
  summoner spell haste have **no reference item**, so they stay unvalued (see `BADIDEAS.md`); for an
  item whose only passive stats are unvalued, the second column equals the first. Both columns are
  sortable.
- Sorting by a stat and the stat filter sidebar keep using the normal stats only.

### UI

Item table (`#/items`) with icon, name, cost, stats and efficiency; sortable by cost, efficiency or
any stat. Left of the table sits the same **stat filter sidebar** as the item shop
(`StatFilterSidebar`, see `item-shop.md`): stat group toggles combined with AND, the
*Search in* switch (stats + passives / stats only / passives only) and Clear. It replaces the old
Data Dragon tag dropdown (the stat groups already cover the stat tags and use the same matching
rules as the shop). The search box (fuzzy, see `search.md`; the table keeps its column sort), the "Only items with stats" checkbox and the sort apply on top
of the stat filter. With the *stats + passives* scope, an item that matched a selected stat only
through its passive gets the same "P" badge after its name; its tooltip lists the matching passive
sentences. Below 720px the sidebar becomes a wrapping row above the table.
