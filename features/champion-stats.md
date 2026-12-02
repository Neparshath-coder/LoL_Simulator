# Feature: Champion stats per level

> Status: implemented

## Purpose

Show the stats of any champion at any level from 1 to 18.

## How it works

### Growth formula (official Riot formula)

```
levelFactor(n) = (n − 1) × (0.7025 + 0.0175 × (n − 1))
stat(n)        = base + growth × levelFactor(n)
```

Applies to: HP, mana/resource, HP regen, mana regen, armor, MR, AD.
Not scaled: movement speed, attack range, crit (0).

### Community Dragon overrides (AD growth, attack speed ratio)

Data Dragon is incomplete for two numbers, so they are taken from the champion's Community Dragon
character record (`Characters/{Name}/CharacterRecords/Root` in `{id}.bin.json`, the same file the
abilities are loaded from, so no extra request):

| Stat | Data Dragon | Community Dragon field |
|---|---|---|
| AD per level | `attackdamageperlevel` is **0 for every champion** (verified on patch 16.23.1) | `damagePerLevelModifiable` |
| Attack speed ratio | not provided | `attackSpeedRatioModifiable` |

The overrides are merged into the Data Dragon champion (`applyChampionStatOverrides`) before any stat
math. While the file is loading, or if it fails, the Data Dragon values are used (AD does not grow,
ratio = base AS) and the UI shows a short note.

### Attack speed

Attack-speed growth is a **percentage bonus**, not a flat value:

```
bonusAS(n)  = attackspeedperlevel/100 × levelFactor(n) + itemBonusAS      (fractions)
AS(n)       = baseAS + ratio × bonusAS                                    (capped at 2.5)
```

`ratio` is the champion's attack speed ratio from Community Dragon. Without it, the old approximation
`ratio = baseAS` (i.e. `AS = baseAS × (1 + bonusAS)`) is used. For many champions the two differ
(Malphite: base 0.736, ratio 0.638), so the approximation gets worse as bonus AS grows with level and items.

### UI

- Champion grid with fuzzy search (best match first, see `search.md`) and role (tag) filter.
- Champion page (`#/champions/{id}`): stat table with a level slider (1–18), showing for each stat the value
  at the chosen level, the base value and the per-level growth; below it an **Abilities**
  section (all ranks, wiki style, DPS from base stats at the chosen level), see `abilities.md`.

## Tests

The formula is valid for any level; the engine accepts levels up to 20 (`ABSOLUTE_MAX_LEVEL`) for the Top role quest reward (see `roles.md`). The Champions page stays at 1–18.

Unit tests in `src/engine/champion.test.ts` check the formula at level 1 (= base), level 18 (growth × 17) and the AS cap, using hand-written fixtures (no real patch data is committed).
