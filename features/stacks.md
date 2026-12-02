# Feature: Stacks (stacking runes, kill-based stacks)

> Status: implemented

## Purpose

Many effects grow during a game. With this feature the user can look at the stats **at a
chosen moment**:

- **Stacking runes**, e.g. Conqueror. The user sets the current stack count with a slider.
- **Kill-based stacks** from runes, items and champion passives, e.g. Relentless Hunter,
  Mejai's Soulstealer or Rengar's trophies. They all read **one shared input**: the
  champion's **kills** and **assists**. A takedown is a kill or an assist.

Stacks that need a **specific target or action** do not use the kill input and are not
modelled. Examples: Kindred's marks, Cho'Gath's Feast, Nasus's Q, and souls or wraiths that
must be picked up (Thresh, Senna).

## Inputs (`StackInputs`, in `src/engine/stacks.ts`)

```ts
interface StackInputs {
  kills: number;        // champion kills, integer >= 0
  assists: number;      // champion assists, integer >= 0
  outOfCombat: boolean; // for out-of-combat effects (Relentless Hunter)
  minutes: number;      // game time in whole minutes, 0 – MAX_GAME_MINUTES (90) (Gathering Storm)
  runeStacks: Record<number, number>; // rune id -> current stacks (own slider per rune)
  aboveHealthThreshold: boolean; // Absolute Focus (default true)
  inRiver: boolean;              // Waterwalking
  crowdControlled: boolean;      // Unflinching
  minionsAbsorbed: number;       // Overgrowth, 0 – MAX_ABSORBED (9999)
  deaths: number;                // 0 – 999 (Glory lost on death)
  hubrisBuffActive: boolean;     // Hubris 90 s AD buff (default true)
  veigarSpellHits: number;       // Veigar: enemy champions hit by abilities, 0 – 9999
  epicMonsters: number;          // Bel'Veth, 0 – 999
  largeUnits: number;            // Bel'Veth and Sion: large monsters / large minions, 0 – 9999
  otherUnitsKilled: number;      // Sion: other minions / monsters, 0 – MAX_OTHER_UNITS (99999)
}
```

`emptyStackInputs()` sets everything to 0 / false, except `aboveHealthThreshold` (true).
Saved inputs from older versions lack the new fields; `sanitizeStackInputs` fills them in
(a missing `aboveHealthThreshold` or `hubrisBuffActive` counts as true). Values are clamped: inputs below 0 count
as 0, fractions are floored, and each effect caps at its own maximum.

Derived counts:

- `takedowns = kills + assists`
- `uniqueTakedowns = min(5, takedowns)`. This assumes every takedown is on a different
  enemy champion until all 5 are counted, which is the best case. It is an approximation,
  because the real value depends on who was killed.

**Deaths** only change Glory (Dark Seal, Mejai's). The order of kills and deaths is unknown,
so all deaths are assumed to come after the takedowns:
`Glory = max(0, min(max, gained) − lossPerDeath × deaths)`. With deaths > 0 the line is
marked **approx.** The Hubris buff, which a death removes, has its own checkbox instead.

## Effects

Every effect only applies when its source is in the build: the rune is on the rune page,
the item is in a slot, or the champion is selected. When a value cannot be read from the
Data Dragon text, the effect is listed as "not modelled" and adds 0. It never guesses a
number.

### Runes with their own stack slider (values read from the Data Dragon `longDesc`)

Runes are identified by their Data Dragon `key`.

| Rune (key) | Slider range | Text that is read | Effect per stack |
|---|---|---|---|
| Conqueror (`Conqueror`) | 0 – max (12) | `X-Y Adaptive Force per stack`, `Stacks up to N` | adaptive: X→Y **AP** per stack by level (linear, approx.); for AD it is ×0.6 (the same ratio as the shards: 9 AP ↔ 5.4 AD) |
| Lethal Tempo (`LethalTempo`) | 0 – max (6) | `[A% Melee \|\| B% Ranged] Attack Speed`, `up to N` | +A % (melee) / +B % (ranged) bonus attack speed |
| Legend: Alacrity (`LegendAlacrity`) | 0 – max (10) | `Gain A% attack speed plus an additional B% for every Legend stack (max N stacks)` | A % base (always, even at 0 stacks) + B % per stack bonus attack speed |
| Legend: Bloodline (`LegendBloodline`) | 0 – max (15) | `B% Life Steal for every Legend stack (max N stacks)`, `At maximum Legend stacks, gain H max health` | B % life steal per stack; +H health at max stacks |
| Legend: Haste (`LegendHaste`) | 0 – max (10) | `B basic ability haste for every Legend stack (max N)` | +B basic ability haste per stack (`basicAbilityHaste`, not the general ability haste) |

- **Adaptive type:** Conqueror uses the same `adaptiveType` as the shards (see `runes.md`).
- **Melee or ranged:** the champion counts as melee when its base `attackRange` is ≤ 250.
  This is an approximation; a few ranged champions with short range, such as Gnar, are
  counted as melee.
- **Legend sliders:** Legend stacks come from takedowns **and** from minions and monsters,
  so each Legend rune has its own slider instead of using the kill input.
- **Conqueror:** stats are added for the chosen number of stacks. The max-stack healing is
  not a stat and is not modelled.

### Time-based runes (read the game time; values from `longDesc`)

| Rune | Text that is read | Steps | Effect |
|---|---|---|---|
| Gathering Storm (`GatheringStorm`) | every line `<i>M min</i>: + P AP or D AD` | k = floor(minutes / 10) | adaptive: the P AP or D AD of the row for k × 10 min, read from the text (0 before 10 min). Past the last row in the text (60 min, then "etc."), the pattern continues: AP = P₁ × k(k+1)/2, AD = AP × 0.6, marked **approx.** |

- Uses the same `adaptiveType` as the shards.
- The **Game time** slider (0–90 min) is always shown, because later time-based effects can
  use it too.

### Situational stat runes (read the condition inputs; values from `longDesc`)

`conditionInputsNeeded(page, trees)` says which inputs the chosen runes need; the panel
shows only those.

| Rune (key) | Input | Effect |
|---|---|---|
| Absolute Focus (`AbsoluteFocus`) | **Above P % health** checkbox (default on; P = 70, read from the text) | adaptive 3 → 30 AP (1.8 → 18 AD) by level, linear, **approx.**; levels 19–20 use the level-18 value. 0 when the box is off |
| Conditioning (`Conditioning`) | Game time | from 12 min: +8 armor and magic resist, then +3 % of **total** armor and magic resist |
| Waterwalking (`Waterwalking`) | **In the river** checkbox | +10 move speed and adaptive 13 → 30 AP by level (AD = AP × 0.6) |
| Unflinching (`Unflinching`) | **Crowd controlled** checkbox | +10 armor and magic resist |
| Overgrowth (`Overgrowth`) | **Minions / monsters absorbed** number | +3 health per full 8 absorbed; at 120 absorbed, +3.5 % max health |
| Manaflow Band (`ManaflowBand`) | own slider 0 – 10 | +25 max mana per stack |
| Biscuit Delivery (`BiscuitDelivery`) | Game time | min(3, floor(minutes / 2)) biscuits, +30 max health each; assumes every biscuit is eaten |

**Order of the percent effects**: Conditioning's % armor / magic resist and Overgrowth's %
max health are applied **last** in `calculateBuild`, after Rengar's bonus AD %, on the total
of base + items + runes + stacks. The extra amount is added to the **From stacks** column.

### Kill-based runes (read the kill input; values from `longDesc`)

| Rune | Text that is read | Stacks | Effect |
|---|---|---|---|
| Relentless Hunter (`RelentlessHunter`) | `Gain N Move Speed out of combat per Bounty Hunter stack` | `uniqueTakedowns` | +N flat move speed per stack, **only when `outOfCombat`** is on |
| Ultimate Hunter (`UltimateHunter`) | `A Ability Haste, plus an additional B Ability Haste per Bounty Hunter stack` | `uniqueTakedowns` | +A + B × stacks ultimate ability haste (`ultimateAbilityHaste`) |
| Grisly Mementos (`GrislyMementos`) | `Collect 1 memento on champion takedowns, up to N total`, `Gain H Trinket Haste for each collected` | `min(N, takedowns)` (every takedown, not only unique ones) | **text only**: +H trinket haste per memento; trinket haste is not a stat in the table |

Treasure Hunter (gold) does not change stats and is not listed.

### Kill-based items (identified by Data Dragon item id)

| Item (id) | Read from the text | Constants (not in the text) | Effect |
|---|---|---|---|
| Dark Seal (1082) | `Gain P Ability Power per Glory`, `up to M`, `L Glory is lost on death` (5) | 2 Glory per kill, 1 per assist | Glory = max(0, min(M, 2·kills + assists) − L·deaths); +P AP per Glory |
| Mejai's Soulstealer (3041) | `Gain P Ability Power per Glory`, `up to M`, `Q% Move Speed at T or higher Glory`, `L Glory is lost on death` (10) | 4 Glory per kill, 2 per assist | Glory = max(0, min(M, 4·kills + 2·assists) − L·deaths); +P AP per Glory; +Q % move speed when Glory ≥ T (after the loss) |
| Gluttonous Greaves (3008), Immortal Path (3168) | `Gain V% Omnivamp on Champion takedown, stacking up to N times` | none | +V % omnivamp × min(N, takedowns) |
| Hubris (6697) | none: the Data Dragon text has empty number placeholders | base 15 AD melee / 10 ranged, +3 melee / +2 ranged per stack | stacks = takedowns; AD = base + per-stack × takedowns, only when takedowns ≥ 1 and the **Hubris buff active** checkbox (default on) is set; off = 0 AD (a death or 90 s without a takedown removes the buff, the stacks stay). |

- Only one Glory item can be owned. If both Dark Seal and Mejai's are in the build, only
  Mejai's counts.
- If the same item is in the build twice, its stack effect counts once.

### Kill-based champion passives (hard-coded, documented exception)

Data Dragon has **no numbers** for champion passives, so a short list is hard-coded in
`CHAMPION_STACK_EFFECTS` in `src/engine/stacks.ts`, keyed by Data Dragon champion id. Values
come from the League wiki (November 2026, live patch 16.23). If a patch changes one of
these passives, update the constant and this table.

| Champion (id) | Stacks | Effect | Notes |
|---|---|---|---|
| Rengar (`Rengar`) | trophies = `uniqueTakedowns` (max 5) | +(trophies + 1)² % of **bonus AD** (1 % at 0 trophies … 36 % at 5) | The wiki only gives "1 % – 36 % based on trophies" and the Community Dragon bin has no per-trophy table; the (n+1)² steps are an **approximation**. The % applies to all other bonus AD (items, runes, other stacks), and is added last. |
| Veigar (`Veigar`) | spell hits + 5 per takedown | +1 AP per stack | No cap. Spell hits = the **Enemy champions hit by abilities** input. |
| Bel'Veth (`Belveth`) | 2 per takedown + 2 per epic monster + 1 per large monster / large minion | bonus attack speed per stack: 0.1 % at level 1, then +0.05 % per level for levels 2–5, +0.10 % for 6–10, +0.15 % from 11 (0.3 % at 5, 0.8 % at 10, 2.0 % at 18, and the level-18 value at 19–20; `belvethAttackSpeedPerStack(level)`) | Values from the Community Dragon bin `Characters/Belveth/Spells/BelvethPassiveAbility/BelvethPassive` (`ChampionStacks` 2, `MonsterStacks` 1, `ASPerStackLevel1Value` 0.1, bonus per level 0.05 / 0.10 / 0.15 from levels 2 / 6 / 11). How the bonuses combine is inferred; this reading matches the wiki's 2 % at 18. Epic = 2 stacks is from the wiki. |
| Sion (`Sion`) | — | +15 max health per champion takedown and per large minion / large monster, +4 per other unit killed | Values from the Community Dragon bin `Characters/Sion/Spells/SionWAbility/SionW` (`HPPerChampKill` 15, `HPPerLargeKill` 15, `HPPerKill` 4). |
| Swain (`Swain`) | 1 Soul Fragment per takedown | +15 health per fragment | In game, fragments drop from any enemy champion death nearby; using takedowns is an **approximation**. |

Researched and **excluded**: Kindred (marks), Cho'Gath (Feast kills), Nasus (Q kills),
Thresh (soul pickup), Senna (marks and wraiths), and Pyke,
Kayn, Smolder, Aurelion Sol, Kog'Maw, Akshan, Briar, Ambessa and Naafiri, which have no
stats from kills.

## Engine API (`src/engine/stacks.ts`, pure, unit-tested)

- `StackInputs`, `emptyStackInputs()`, `sanitizeStackInputs(inputs)` (kills and assists capped at `MAX_KDA_COUNT` = 999, minutes floored and clamped to 0 – `MAX_GAME_MINUTES` = 90), `takedowns(inputs)`, `uniqueTakedowns(inputs)`.
- `stackableRunes(runePage, runeTrees)` returns the chosen runes that get a slider, with
  `{ rune, max }`. Runes whose text cannot be read are left out.
- `stackStats(champion, level, items, runePage, runeTrees, inputs, adaptive)` returns
  `{ stats: StatBlock, effects: StackEffectLine[] }`.
  `StackEffectLine = { source: 'rune' | 'item' | 'champion', name, stacks, maxStacks: number | null, summary: string, modelled: boolean, approx: boolean }`.
  `summary` is plain text, for example "+24.0 AP (8 Glory)".
- Rengar's percentage is **not** added in `stackStats`. Instead `stackStats` returns
  `bonusAdPercent` (fraction), and `calculateBuild` applies it to the bonus AD from items,
  runes and stacks. The result is added to the stacks column.
- `calculateBuild(champion, level, items, runePage?, stacks?)` gets a new
  `stacks: StatBlock` and `stackEffects: StackEffectLine[]` in `BuildResult` (empty when nothing applies). Then
  `total = base + items + runes + stacks`. Stack move speed (flat and %) and bonus attack
  speed go through the existing move-speed and attack-speed formulas. Omitting `stacks`
  gives the same result as before.
- The text parsers are exported and tested against the real Data Dragon strings, with tags
  stripped via `plainText`. A tested failure case returns `null`.

## UI

- A **Stacks** panel on the build calculator, below the rune page:
  - A **Game time** slider (0 – 90 min, step 1) labelled with the minutes.
  - Number inputs for **Kills**, **Deaths** and **Assists** (min 0, step 1), and a checkbox
    **Out of combat**.
  - Only when the rune page needs them: **Above 70 % health**, **In the river** and
    **Crowd controlled** checkboxes and a **Minions / monsters absorbed** number input.
  - Only when the build needs them (`buildInputsNeeded(champion, items)`): **Hubris buff
    active** (Hubris), **Enemy champions hit by abilities** (Veigar), **Epic monsters**
    (Bel'Veth), **Large monsters / large minions** (Bel'Veth or Sion, shown once) and
    **Other minions / monsters killed** (Sion).
  - On/off effects (Absolute Focus, Conditioning, Waterwalking, Unflinching) show "active" or
    "inactive" instead of a stack count.
  - One slider per stackable rune on the rune page (label: rune name and `n / max`).
  - A list of the active effects (`StackEffectLine`): name, stacks and summary. Lines that
    are not modelled are shown greyed, with "(not modelled)". Approximations are marked
    "(approx.)".
  - The panel is collapsible and always shown. It opens by default when a slider or an
    effect exists; otherwise a short hint says which runes, items and champions use it.
  - Text-only effects (Grisly Mementos) show their number but are marked
    "(not modelled)" because they do not change a general stat.
- The stat table gets a **From stacks** column after "From runes". It is shown only when
  any stack stat is non-zero.
- Stack inputs are kept when the champion, items or runes change. Slider values are clamped
  to the new maximum.

## Not included yet

- Damage-only stacks (Dark Harvest souls).
- An exact Rengar trophy table (no source has one).
