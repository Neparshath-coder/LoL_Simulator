# Feature: Derived metrics

> Status: implemented

## Purpose

Turn raw stats into numbers that answer real questions ("how tanky?", "how much damage?").

## Metrics

| Metric | Formula |
|--------|---------|
| Damage multiplier | `100 / (100 + r)` if r ≥ 0, else `2 − 100 / (100 − r)` |
| Effective HP (physical) | `HP / multiplier(armor)` = `HP × (1 + armor/100)` for armor ≥ 0 |
| Effective HP (magic) | same with MR |
| Damage reduction | `1 − multiplier(r)` = `r / (100 + r)` for r ≥ 0; negative for negative r |
| Auto-attack DPS | `AD × AS × (1 + critChance × (critDamage − 1))`, critDamage = 1.75 base (+ item bonus, e.g. Infinity Edge +0.3), critChance capped at 1 |
| Attack speed | capped at 2.5 |

The negative-resist formula in the first draft (`HP × 2 / (2 − r/100)`) did not match the game; the multiplier above is the real one (e.g. −50 armor → 1.333× damage, EHP 0.75 × HP). All functions live in `src/engine/derived.ts`, are pure and unit-tested, including edge
cases (0 armor, negative armor, crit > 100%).

## Not included yet

On-hit effects — see `TODO.md`. Penetration / lethality against a specific enemy (EHP against an attacker, AA damage after armor) is in `enemies.md`. Cooldown metrics, damage amps, shields and EHP with shields come from item passives, see `item-effects.md`.
