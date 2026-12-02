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

### Attack speed

Attack-speed growth is a **percentage bonus**, not a flat value:

```
bonusAS(n)  = attackspeedperlevel/100 × levelFactor(n) + itemBonusAS      (fractions)
AS(n)       = baseAS + ratio × baseAS × bonusAS            (ratio ≈ baseAS — see limitation)
```

For the MVP we use `ratio = baseAS`, i.e. `AS = baseAS × (1 + bonusAS)`, and
cap the result at 2.5 attacks/second. The UI marks AS as approximate.

### UI

- Champion grid with search and role (tag) filter.
- Champion page (`#/champions/{id}`): stat table with a level slider (1–18), showing for each stat the value
  at the chosen level, the base value and the per-level growth; below it an **Abilities**
  section (all ranks, wiki style, DPS from base stats at the chosen level), see `abilities.md`.

## Tests

The formula is valid for any level; the engine accepts levels up to 20 (`ABSOLUTE_MAX_LEVEL`) for the Top role quest reward (see `roles.md`). The Champions page stays at 1–18.

Unit tests in `src/engine/champion.test.ts` check the formula at level 1 (= base), level 18 (growth × 17) and the AS cap, using hand-written fixtures (no real patch data is committed).
