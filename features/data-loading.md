# Feature: Data loading (Data Dragon)

> Status: implemented

## Purpose

Load the current champion and item data from Riot Data Dragon and convert it into the
app's own normalised types.

## How it works

1. Fetch `https://ddragon.leagueoflegends.com/api/versions.json`; the first entry is the
   latest patch (e.g. `"15.24.1"`).
2. Fetch in parallel:
   - `cdn/{version}/data/en_US/champion.json`
   - `cdn/{version}/data/en_US/item.json`
   - `cdn/{version}/data/en_US/runesReforged.json` (rune trees, see `runes.md`)
3. Normalise (`src/data/normalize.ts`, pure and tested):
   - **Champion** → `{ id, key, name, title, tags, image, stats: { base, perLevel } }` (`image` = file name only; URLs are built in `api.ts`). Data Dragon `attackspeedperlevel` (2.5 = 2.5 %) is stored as a fraction (0.025).
     mapping Riot fields (`hp`, `hpperlevel`, `armor`, `armorperlevel`, `spellblock`,
     `attackdamage`, `attackspeed`, `attackspeedperlevel`, `movespeed`, `attackrange`,
     `hpregen`, `mp`, `crit`, …) to our `StatBlock` names.
   - **Item** → `{ id, name, gold: { total, base, sell }, stats: StatBlock, tags, from, into, image, description }`
     where `stats` merges the Data Dragon `stats` object **and** the stats parsed from
     the description (see `item-stats.md`), plus `roleLock` / `roleTrigger` for role-quest items (tier 3 boots, World Atlas and its upgrades, jungle pets; see `roles.md`) and `transformsFrom` (base item id) for fully stacked tear items, and `starter` for starter items (no components, tag `Lane` or `Jungle`, every `into` item built only from it; used by the one-starter rule, see `build-calculator.md` → "Item rules").
   - **Role quests** → `normalizeRoleQuests(rawItems)` → `RoleQuestData` (Mid bonus percent + reward lines per role) read from the non-buyable quest items ("Mid Lane Quest Reward", …) before filtering.
   - **Rune trees** → `normalizeRuneTrees(raw)` → `RuneTree[]` (slot 0 = keystones). Rune icons are served without a version: `cdn/img/{icon}`.
4. Filter items to those buyable on Summoner's Rift: `gold.purchasable === true`,
   `maps["11"] === true`, `inStore !== false`, and no `requiredChampion` / `requiredAlly`.
   Items whose id is ≥ 100000 are dropped: they are Swiftplay/Arena-style mode copies (e.g. 323075 Thornmail, 667101 Gambler's Blade); verified against live `item.json` that every real Summoner's Rift item has an id below 100000 (max 8020). Items Data Dragon lists for ARAM (`maps["12"] === true`) but not for map 453 (the other Summoner's Rift map id in `maps`) are ARAM-only items that are wrongly also flagged for map 11 and are dropped too (Guardian's Horn/Blade/Orb/Hammer, Cappa Juice; verified against live `item.json` 16.23.1: real Rift items either have map 453 or are Rift-only, like the jungle pets, which have only map 11). Duplicate names (same item under multiple ids) are de-duplicated.
   **Exception — fully stacked tear items** (`transformsFromTear` in `normalize.ts`): Muramana, Seraph's Embrace, Fimbulwinter and Diadem of Songs are not purchasable (`purchasable: false`, `inStore: false`) but are kept so builds can use the stacked version. An item is kept when its id is < 100000, `maps["11"]` is true, its `specialRecipe` points to an item that passes the buyable filter, and that base item's text says "Transforms into {name} at N max Mana". No id list: other `specialRecipe` items (support quest upgrades like Runic Compass, old quest items, mode copies) do not match. Such items get `Item.transformsFrom` = base item id and no role lock.
5. Cache the normalised result in `localStorage` keyed by version. On next load, if
   `versions.json` returns the same version, use the cache. Storage errors are ignored.
6. `<GameDataProvider>` (mounted once in `App.tsx`) loads the data; `useGameData()` → `{ status: "loading"|"ready"|"error", version, champions, items, runeTrees, roleQuests, error, retry }`.

Details: items are de-duplicated by name (lowest numeric id wins) and also require `gold.total > 0`. Cache key is `lolsim:data:v11:{version}` (v3 added rune trees, v4 added `roleQuests` and `Item.roleLock`, v5 added `Item.roleTrigger` and the World Atlas lock, v6 added the basic/ultimate/summoner spell haste stat keys, v7 drops the ARAM-only items, v8 adds the fully stacked tear items and `Item.transformsFrom`, v9 adds `Item.starter`, v10 adds `Item.colloq` search aliases, v11 sorts the rune trees into in-game order; older caches are ignored; **bump the key whenever `normalize` adds or changes a field**, otherwise browsers keep the old snapshot without it); writing a new version removes older `lolsim:data:*` entries. On read, `withDefaultStats` fills every item stat key that is missing or not a number with 0, so a snapshot cached before a new stat key was added can never show `NaN` (tested in `cache.test.ts`). The version list is always fetched from the network (tiny); only champion/item JSON is cached. Units: percent stats are fractions everywhere (see `src/types.ts`).

## Error handling

- Rune trees are optional: if `runesReforged.json` fails or normalises to an empty list, the app still loads with `runeTrees = []`, the picker shows "Runes unavailable", and that snapshot is **not** cached, so the next load retries. A cached snapshot with an empty `runeTrees` counts as a cache miss (pure check `isUsableSnapshot` in `cache.ts`, tested in `cache.test.ts`).
- Stat shard values are loaded separately, in the background, from Community Dragon `perks.json` (`src/data/shards.ts`, own cache key `lolsim:shards:v1:{version}`); until then, or if it fails, the fallback constants are used. See `runes.md`.

- Network failure → show an error with a retry button.
- Cache read/write throwing (private mode) → silently fall back to network.
