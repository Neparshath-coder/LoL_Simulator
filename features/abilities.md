# Feature: Champion abilities

> In the build calculator the ability target can be an enemy setup instead of the manual inputs, see `enemies.md`.

> Status: implemented

## Purpose

Show every champion ability (passive, Q, W, E, R and all their variants) with its numbers
and scalings, on the Champions page (per-rank overview) and in the Build Calculator
(evaluated for the build's stats and the chosen ranks).

## Data sources

Data Dragon alone is not enough: `champion/{Id}.json` has cooldown, cost and range per rank,
names, icons and tooltip text, but the damage numbers are gone (`effect` arrays are zeros,
tooltip placeholders such as `{{ totaldamage }}` are never filled).

| Source | Used for |
|--------|----------|
| Data Dragon `cdn/{version}/data/en_US/champion/{Id}.json` | ability names, icons (`img/spell/`, `img/passive/`), description / tooltip text, the **tags around placeholders** in the tooltip (`<magicDamage>{{ totaldamage }}</magicDamage>` → damage type), resource name (`partype`), cost type |
| Community Dragon `raw.communitydragon.org/{major.minor}/game/data/characters/{id}/{id}.bin.json` (id lower-case) | spell numbers: `DataValues` (named per-rank values), `mSpellCalculations` (formulas), `cooldownTime`, `mana`, `castRange`, `castRadius`, `castConeDistance`, `missileSpeed`, cast time, ammo/charges, child spells (forms, weapons, recasts) |

- The Community Dragon patch folder is derived from the Data Dragon version (`16.23.1` → `16.23`);
  if that folder returns 404, fall back to `latest`, and show the patch actually used.
- Ability data is loaded **lazily, one champion at a time**, when a champion is opened
  (files are 50–500 KB). The normalised result (small) is cached in `localStorage` keyed by
  version + champion id; a quota error evicts older ability entries and is never fatal.
- The cache key is `lolsim:abilities:p{PARSER_VERSION}:{version}:{championId}`
  (`PARSER_VERSION` in `abilityParser.ts`, currently 6); **bump it after every parser or
  shape change** so users do not keep stale results. Writing evicts entries of other
  patches and older parser versions. A result loaded from the `latest` fallback is not
  cached (the real patch folder is retried next time).
- The same bin file also gives two champion stats Data Dragon lacks (AD per level, attack speed
  ratio) as `statOverrides`, see `champion-stats.md`.
- Both CDNs send `access-control-allow-origin: *`; Community Dragon returns a plain 404 for a
  missing patch folder, which the `latest` fallback relies on.

### Index conventions (verified against Data Dragon on patch 16.23)

| Field | Layout |
|-------|--------|
| `DataValues[].values`, `mEffectAmount[].value`, `mMaxAmmo`, `mAmmoRechargeTime` | 7 entries, index 0 = rank 0 (dummy), 1..N = rank 1..N |
| `cooldownTime`, `castRange`, `castRadius` | 7 entries, index 0 = rank 0 (dummy), 1..5 = rank 1..5 |
| `mana` | 6 entries, index 0 = rank 1 |
| ByCharLevelFormula `values` | index = champion level |
| ByCharLevelBreakpoints | Level1Value, + per-level rate each level, + one-time bonus at each breakpoint |

`DataValuesModeOverride` (ARAM, Arena, ...) is ignored.

### Formula stat mapping (`mStat` / `mStatFormula`)

Derived empirically from all champions (comment above `statRef` in `abilityFormula.ts`):

| mStat | Stat |
|-------|------|
| 0 / missing | AP |
| 1 | armor |
| 2 | AD |
| 4 | attack speed |
| 6 | MR |
| 7 | move speed |
| 8 | crit chance |
| 9 | crit damage multiplier |
| 10 | ability haste (1 example) |
| 12 | max HP |
| 18 | life steal (1 example) |
| 29 | lethality |
| 31 | attack range |

13-16 are not understood and flagged unparsed. `mStatFormula`: missing = total, 1 = base,
2 = bonus (ignored for AP, crit, lethality, range, haste, life steal).
Damage type order: the calculation's `DamageType` (0 physical, 1 magic, 2 true), then the
tooltip tag, else inferred from the scaling (AP only -> magic, AD only -> physical; flagged
`inferred`).

## What is shown per ability

| Stat | Notes |
|------|-------|
| Damage | per formula, with **damage type** (physical / magic / true / mixed) taken from the tooltip tag around the calculation |
| Damage breakdown | per hit / per tick, number of hits, maximum total (e.g. Katarina R) when the data names them |
| %HP damage | % of target max / current / missing health, and **execute thresholds** |
| Minion / monster modifiers | e.g. "deals 60 % to minions", bonus monster damage, monster damage caps |
| Cost + resource type | Mana / Energy / Health / Fury / Heat / none; **cost per second** for toggles (Singed Q) |
| Cooldown | per rank; in the Build Calculator also after ability haste: `cd × 100 / (100 + AH)` |
| Charges / ammo | max charges and recharge time (Teemo R, Corki R, Akali R) |
| Range, radius, cone | `castRange`, `castRadius`, `castConeDistance` |
| Projectile speed | `missileSpeed` (missile spec) |
| Cast time | wind-up |
| Effect duration | buff / zone / channel duration, separate from CC duration |
| Recast window | time to recast, and immunity windows (e.g. untargetable / CC-immune durations) |
| Shield, heal | with heal & shield power applied in the Build Calculator |
| Crowd control | **type** (stun, root, slow, knock-up, charm, fear, taunt, silence, suppression, sleep, blind, polymorph, grounded, …), **duration** and **strength** (slow %) |
| Damage reduction | % or flat damage reduction (Braum E, Alistar R) |
| Self-buffs | bonus AS, MS, AD, armor, MR, … granted by the ability |
| Empowered / on-hit autos | e.g. Nasus Q, Jax W; whether the ability **can crit** (only when the data says so, otherwise not shown) |
| DPS | `damage / cooldown` (after ability haste in the Build Calculator) |
| DPS while active | `damage / effect duration`, only for abilities whose damage is dealt over a **finite** active window of the ability itself (Rumble Q flamethrower, channels such as Malzahar R / Katarina R). **Not** shown for permanent / toggle effects (Amumu W) or for DoTs that belong to a passive (Brand's burn is his passive, not Brand W). |
| Damage after resistances | Build Calculator only: against a target with editable armor / MR / max HP / current HP %, using the build's lethality and penetration (same formulas as `derived.ts`) |

A value that the generic parser cannot resolve (unknown formula part, hashed name such as
`{eb74898c}`) is **shown raw and flagged** "unparsed" (owner decision; hand-written
corrections may come later, see `TODO.md`).

## Special champions

- **Primary abilities** come from the CharacterRecord's `spells` (Q, W, E, R) and the
  passive spell; Data Dragon spell index i = slot i.
- **Forms** (transforming champions, recasts): every non-primary spell object that has a
  slot, a different icon than the slot's primary, and its own cooldown / name / numbers,
  and is not a helper. Slot comes from the ability object, else the icon file name
  (`Nidalee_Q2`, `JayceQ_Ranged`, `Q_Calibrum`). All forms are shown at the same time under
  their slot (Nidalee Q: Javelin Toss / Takedown). Recasts (Aatrox Q2/Q3) also appear as forms.
  Form labels come from the leading `<keywordMajor>` of the tooltip or the spell name; they
  are cosmetic and can be wrong (known: Jayce W, a few Yuumi / Karthus variants).
  Forms without Data Dragon text (e.g. Cougar spells) have no tooltip; their values are all
  calculations plus unused data values, with inferred damage types.
- **Aphelios**: the five weapon Qs are listed at the same time with `group` = weapon name
  and a `weaponAttack` block (auto attack) shown **above** each. Limitation: the data has no
  on-hit text; weapon range only where a data value exists; four weapon cooldowns are
  calculations, not arrays.
- **Helper spells** (missiles, dummies, buffs such as `RumbleCarpetBombMissile`) never
  become abilities; their numbers are searched for the parent.
- **Toggles**: `bIsToggleSpell` and (`<toggle>` in the tooltip or a per-second cost).

## Evaluation (`src/engine/abilities.ts`)

- Context = the build's `base` and `total` stat blocks, level, attack speed, optional
  target `{armor, magicResist, maxHp, currentHpPercent}` and stacks. Rank < 1 gives 0 /
  no cooldown.
- `linearize` / `describeValue` print a value as `flat per rank + sum of ratio x stat`.
- **Cooldown**: basic ability haste for Q/W/E, ultimate haste for R (also for
  `cooldownScale` values inside formulas); skipped when the spell ignores haste. A cooldown
  given only as a calculation (Aphelios `...qcd`) is read via `Ability.cooldownValueId`.
- **Charges**: `effectiveCooldown` = the longer of the cooldown and the charge recharge
  time, both after haste (`rechargeIgnoresHaste` from `mAmmoNotAffectedByCDR`). Sustained
  DPS uses it, so Teemo R is ~35 s, not the 0.25 s lock-out.
- **Damage of a cast** sums the damage values except:
  - role `amp` (percent modifiers without a stat or target-HP part, e.g. Garen E nearest
    enemy bonus, Zed R amp) and min / max / per-tick / per-second / empowered / cap /
    secondary values;
  - the per-hit view of a `total` value with the same name stem (Teemo E impact damage
    stays next to its DoT total);
  - a damage value that equals another value times a constant < 1 (Darius Q handle vs
    blade). Limitation: tooltip-only alternates that are not a clean multiple can still be
    counted twice.
- **Window links need evidence**: a `total` damage value is linked to a duration only when
  the tooltip says "over N seconds", the total's expression multiplies by that duration's
  series (Katarina R `*2.5`), or the duration sits in the same clause as the damage
  ("dealing X damage over / for Y seconds", or "spins for Y seconds, dealing X damage") with
  no other effect word in between (stun, slow, reduc, gain, mark, shred, armor, resist, attack
  speed, move, reveal, vision, root, silence, grant, heal, shield). Merely sharing a sentence
  or being the ability's only duration is not enough (Garen Q speed, Zilean Q fuse, Kayle Q
  shred, Sona Q aura get no window). The duration-first form needs a verb directly before
  "for" and no effect word just before it; "attacks deal X for N seconds" (on-hit buffs,
  Master Yi E) is not a window.
- **Non-damage durations** never become a damage window, from any rule: ids naming slow,
  attack speed (`as...`), vision, stun, fear, leash, tether, tooltip, buff (not debuff),
  on-hit or growth (Quinn Q, Camille E / W, Nocturne Q / E, Anivia R).
- **Derived totals**: an ability with only per-second damage gets a derived total = per
  second x duration (`derived: true`) only when the duration is in the same clause (rule
  above) or is named like a zone / trail / pool / channel / cloud / field / dot / burn
  (Rumble R `trailduration`, Nidalee W `dotduration`; `growth` names such as Anivia R
  `growthtime` are blocklisted). Not for toggles or
  passive effects.
- **Passive sections**: a section opens only from the **label text** inside a
  `<spellPassive>` / `<spellActive>` tag ("Passive..." opens passive, "Active..." opens
  active, other labels such as Udyr's "Mantle Stance:" open nothing; Riot wraps some active
  labels in `<spellPassive>`, e.g. Ashe Q). A passive section ends at the next paragraph break (`<br><br>`) or
  `<spellActive>`; values inside are `passiveEffect`.
- **Per-stack values** (role `perStack`: Yasuo E, Twitch E, Varus W) count in a cast's
  damage multiplied by `ctx.stacks` (default 1); expressions that already contain stacks and
  `max...perstack` values are not multiplied again.
- **Tooltip-only** comes from the calculation's `tooltipOnly` flag, or from an id containing
  `tooltip` only when the same ability has the same value without `tooltip` (a duplicate
  view). Lone `...tooltip` values are real (Rammus W armor / MR). Per-stack buffs (Garen W
  resists) are skipped by `buffStats` unless stacks are given.
- **DPS while active** = damage / `overDuration` window ("... over N seconds", "Total over N
  seconds", a total linked to the ability's single duration value such as Katarina R, or a
  derived total). Never for toggles, for values in the tooltip's **Passive** section
  (`passiveEffect`: Teemo E, Fizz W), or for abilities without a real cooldown (<= 0.5 s)
  that have no channel and no charges.
- **Damage after resistances**: % reduction -> % penetration -> flat penetration; lethality
  is flat (no level scaling); penetration never takes a positive resist below 0. Mixed or
  unknown damage types are flagged `typeUnknown` (shown, not reduced). Damage needing target
  health returns `needsTarget` without a target.
- **Heal & shield power** applies to heal / shield values only, not to lifesteal-like
  percentages.
- **`buffStats`** returns the caster's own buffs by default (`includeAllies` opts in to ally
  buffs such as Braum W's ally armor or Annie E); tooltip-only and unparsed values are
  skipped; a percent value is never applied as a flat stat. The UI checkbox decides which
  buffs are added.
- **Classification** (kind, CC type, slow vs speed buff, damage reduction, debuff / shred,
  execute, minion / monster modifiers, ...) is regex heuristics over value names and the
  tooltip words directly around the number; tested in `abilityClassify.test.ts`.

## Coverage

Patch 16.23: 173 champions, 945 abilities (865 primary + 80 forms on 67 champions), 3892
values, **51 unparsed (1.31 %)**. Causes: tooltip placeholders that resolve nowhere
(`f1`, `effectNamount`), data values without numbers (script-set), hashed formula parts,
conditional calculations. Forms without own numbers are kept only when they are real casts
(Aatrox Q2/Q3, Lee Sin Q2/W2/E2, Zed R2, Elise Spider Q, ...); helper spells such as
`TeemoRTrap` or `JhinETrap` are dropped.

Known limits: form labels are guessed; forms without tooltip text have inferred damage
types; the health basis of tokenless passive percentages (Brand) is unknown; mutually
exclusive variants are summed in a cast's damage (Heimerdinger R empowered Q / E, Hwei Q's
three spells); lock-out cooldowns inflate DPS (Karthus Q 1 s, Bel'Veth R 1 s recast).

## Champions page

An "Abilities" section under the stats table. Each ability shows icon, name, slot, text
and a stats table with **all ranks** in the wiki style:
`80 / 125 / 170 / 215 / 260 (+80% AP)`. Damage per cast, DPS and DPS while active are
also listed **per rank**, computed from the champion's base stats at the selected level (no
items, labelled "at base stats, no items").

Shared display (`AbilityList`): loading state, error box with Retry, a note when the
Community Dragon patch differs from the Data Dragon version; abilities grouped under P / Q /
W / E / R with every form visible (form / weapon name as a badge); Aphelios' weapon
auto-attack card above each weapon Q. Each card: icon, name, slot, description (3 lines,
click to expand) and a table of facts (cost, cooldown, charges, cast time, range, radius,
cone, width, projectile speed, toggle), values (damage, %HP, execute, minion / monster,
shield, heal, CC, damage reduction, buffs, durations, recast / immunity windows, on-hit)
and a summary (damage per cast, DPS, DPS while active, empowered / can crit). Colours follow
the damage type; inferred types get a "?" tooltip; unparsed values show raw text with a red
"unparsed" flag (script-set values whose raw data is an object show "script value");
tooltip-only values are hidden, except damage values (they count in "Damage per cast" and
are shown with a "(tooltip)" label). Value names are split into words from a known-word
list (`prettyName`); hashed names show "Unknown value". A value that is a percent of a stat or of
target health is shown as an amount in the build view, not as a percentage.

## Build Calculator

An "Abilities" panel below the derived metrics:

- **Rank inputs per slot (owner decision: manual)**. Q/W/E 0–5, R 0–3 (max rank from data).
  Default ranks are level-aware and always valid (`defaultRanks(level)`: Q from level 1, W
  from 2, E from 3, R from 6), applied on champion change; a later level change does not
  touch the ranks. At rank 0 the rank-specific facts (cost, cooldown, range, radius,
  charges) are hidden. Forms and Aphelios weapons share their slot's rank; passives use rank 1.
  Ranks and checked buffs reset when the champion changes. When the ranks are impossible at the chosen level
  (sum > level, a basic ability above `ceil(level / 2)`, R above 1/2/3 at level 6/11/16)
  a warning is shown, but the input is not blocked.
- Values are evaluated with the build's final stats (AP, total / bonus AD, max / bonus HP,
  armor, MR, …) and the chosen rank; level-based values (passives) use the build level.
- Target inputs: armor, MR, max HP, current HP % (defaults 80 / 50 / 2500 / 100 %), used for
  "after resistances" and %HP damage. A **Buff stacks** input (default 1) is passed as
  `ctx.stacks` for per-stack damage and buffs (separate from the Stacks panel).
- Number inputs (`NumberField`) keep the typed text while editing and commit only valid
  numbers; target HP % is converted and clamped by `toTargetInputs` (engine).
- Self-buffs have a checkbox (one per value: the key includes the value's index, so two
  values sharing an id are separate); checked buffs are added in a **From abilities** column of
  the stats table, plus **Total (with abilities)**; both columns appear only when a buff is
  checked. A checkbox is offered only when `buffStats` would apply the buff (no ally or
  stackless per-stack buffs). Buff values are computed from the stats **without** ability
  buffs (no feedback loop): ability buffs do not change ability numbers or derived metrics.
  Move speed is recomputed from flat + percent parts with soft caps, attack speed with its
  cap (`applyAbilityBuffs`).

## Code layout

- `src/data/abilities.ts` - URLs, fetch Data Dragon detail + Community Dragon bin, patch
  folder fallback, `useChampionAbilities(championId)` hook; `src/data/abilityCache.ts` -
  localStorage cache. Types in `src/types.ts` (`ChampionAbilities`, `Ability`,
  `AbilityValue`, `ValueExpr`).
- `src/engine/abilityFormula.ts` (formula parts -> `ValueExpr`, stat mapping),
  `abilityTooltip.ts` (placeholder + wrapping tag + nearby words), `abilityClassify.ts`
  (kind, damage type, CC, buff stat), `abilityParser.ts` (`buildChampionAbilities`).
- `src/engine/abilities.ts` — pure: evaluate a value at a rank / level for a stat block,
  cooldown after haste, DPS, DPS while active, damage after resistances, rank validity,
  self-buff stats.
- `src/engine/abilityView.ts` — pure display logic: formatters (`fmtRanks`, `scalingText`,
  `prettyName`), row builders (`abilityRows`, `valueRows`, `weaponAttackRows` →
  `ViewRow[]`), `groupBySlot`, `defaultRanks`, `championAbilityContext`, `buffKey`, `toTargetInputs`.
  `src/engine/abilityBuffs.ts` — `abilityBuffContribution`, `applyAbilityBuffs` (also returns `attackSpeedDelta`).
- `src/components/AbilityList.tsx` (shared by both pages) and `AbilityBuildPanel.tsx` (rank,
  target, stack inputs and warnings in the Build Calculator), `NumberField.tsx` (number
  input that keeps the typed text while editing).
- Tests use trimmed real excerpts of Community Dragon / Data Dragon JSON
  (Annie, Rumble, Nidalee, Aphelios, …) as fixtures.
