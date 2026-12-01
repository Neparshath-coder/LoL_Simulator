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
3. Normalise (`src/data/normalize.ts`, pure and tested):
   - **Champion** → `{ id, key, name, title, tags, image, stats: { base, perLevel } }` (`image` = file name only; URLs are built in `api.ts`). Data Dragon `attackspeedperlevel` (2.5 = 2.5 %) is stored as a fraction (0.025).
     mapping Riot fields (`hp`, `hpperlevel`, `armor`, `armorperlevel`, `spellblock`,
     `attackdamage`, `attackspeed`, `attackspeedperlevel`, `movespeed`, `attackrange`,
     `hpregen`, `mp`, `crit`, …) to our `StatBlock` names.
   - **Item** → `{ id, name, gold: { total, base, sell }, stats: StatBlock, tags, from, into, image, description }`
     where `stats` merges the Data Dragon `stats` object **and** the stats parsed from
     the description (see `item-stats.md`).
4. Filter items to those buyable on Summoner's Rift: `gold.purchasable === true`,
   `maps["11"] === true`, `inStore !== false`, and no `requiredChampion` / `requiredAlly`.
   Items whose id is ≥ 100000 are dropped: they are Swiftplay/Arena-style mode copies (e.g. 323075 Thornmail, 667101 Gambler's Blade); verified against live `item.json` that every real Summoner's Rift item has an id below 100000 (max 8020). Duplicate names (same item under multiple ids) are de-duplicated.
5. Cache the normalised result in `localStorage` keyed by version. On next load, if
   `versions.json` returns the same version, use the cache. Storage errors are ignored.
6. `<GameDataProvider>` (mounted once in `App.tsx`) loads the data; `useGameData()` → `{ status: "loading"|"ready"|"error", version, champions, items, error, retry }`.

Details: items are de-duplicated by name (lowest numeric id wins) and also require `gold.total > 0`. Cache key is `lolsim:data:v2:{version}`; writing a new version removes older `lolsim:data:*` entries. The version list is always fetched from the network (tiny); only champion/item JSON is cached. Units: percent stats are fractions everywhere (see `src/types.ts`).

## Error handling

- Network failure → show an error with a retry button.
- Cache read/write throwing (private mode) → silently fall back to network.
