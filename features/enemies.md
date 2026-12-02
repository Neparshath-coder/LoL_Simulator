# Feature: Enemy champions and matchups

> Status: implemented

## Purpose

In the build calculator, add up to **5 enemy champions**, each configured with the same
details as your own build, and see per enemy:

- **your damage against them** (auto attacks and every ability, after their armor / magic
  resist and your penetration),
- **their effective HP against you** (their HP and resists against your penetration),
- **your effective HP against them** (your HP and resists against their penetration),
- their damage against you (the same numbers the other way round, so a matchup is readable
  from both sides).

## Build setups

Your build and each enemy are the same thing: a **build setup** (`BuildSetup` in
`src/engine/buildSetup.ts`): champion, level, role (+ in jungle), 6 item slots (+ Bot boots
slot), elixir, rune page, stack inputs, item effect inputs, ability ranks and checked
ability self-buffs. The build calculator page holds one setup for you and a list of 0–5
enemy setups.

The editor UI (`BuildEditor` component) is the former body of the build calculator page and
is reused unchanged for every setup, so an enemy has exactly the same options as you:
champion picker, level, role, items, elixir, runes, stacks, item passives, stat table,
derived metrics, ability ranks and self-buff checkboxes.

## Tabs

A tab row above the editor: **You**, **Enemy 1 … Enemy 5** (labelled with the enemy's
champion name and portrait once picked), and **+ Add enemy** (hidden at 5 enemies). Each
enemy tab has a remove (×) button. The selected tab's setup is shown in the editor; the
other setups keep their state. A new enemy starts empty (no champion, level 11, role None).

## Combat stats

Matchup numbers use each side's **combat stats**: the final total with the enabled
situational item effects **and** the checked ability self-buffs (`combatStats` in
`src/engine/matchup.ts`: `situationalTotal` + ability buff contribution, attack speed
recomputed with its cap). Whatever you switch on for a side is assumed to be active in
the fight. Shields use the enabled situational shields of that side.

## Matchup section

Shown below the editor on every tab when your champion and at least one enemy champion
are picked. One card per enemy (`MatchupPanel`):

| Block | Content |
|-------|---------|
| Header | enemy portrait, name, level; their combat HP, armor, magic resist |
| Your damage to them | their armor / MR after your penetration (and the damage multiplier); auto attack: average damage per hit (crit averaged) and AA DPS after armor; every ability with damage: damage per cast and DPS after resists, also as % of their HP |
| Their effective HP vs you | physical / magic (against your penetration), true (= HP), with their enabled shields |
| Their damage to you | the same as "your damage" in the other direction |
| Your effective HP vs them | physical / magic (against their penetration), true (= HP), with your enabled shields |

Layout: each card has one row per direction, the damage table on the left and the matching
effective HP list on the right (one column on narrow screens). Wide tables scroll horizontally
inside their block instead of overflowing into the neighbour.

Ability damage uses the abilities of the attacking side's champion (loaded lazily like
before), its ranks, and the defending side as the target: max HP = defender's combat HP,
current HP = 100 %. Unknown / mixed damage types stay unreduced and are marked, as in
`abilities.md`. Abilities whose data is still loading or failed show a short status.

## Formulas (`src/engine/matchup.ts`, pure, unit-tested)

- Effective resist: `effectiveResist(resist, percentPen, flatPen)` from `abilities.ts`
  (percent penetration first, then flat; resists ≤ 0 are not reduced).
  Physical: attacker's `armorPenPercent` and `lethality`. Magic: `magicPenPercent` and `magicPenFlat`.
- EHP against an attacker: `HP / damageMultiplier(effectiveResist(...))`; true damage EHP = HP;
  with shields: `(HP + shields of that type) / multiplier`.
- Auto-attack damage per hit: `AD × (1 + critChance × (critDamage − 1))` (crit chance capped
  at 1) before armor. After armor, normal and crit hits are reduced separately by the defender's
  Randuin's / Warden's Mail / Plated Steelcaps and averaged (formula in `item-effects.md`, *Damage
  reduction*); item on-hit damage (Recurve Bow, BotRK, Kraken Slayer, …) is added per hit, each line
  after its own resist (not reduced by Steelcaps / Warden's / Randuin's); AA DPS = per hit × attacks
  per second, slowed by the defender's Frozen Heart (`item-effects.md`, *On-hit damage*).
- Spellblade (Sheen line): an extra row with the damage per proc before and after the matching
  resist; not added to AA DPS.
- Attacker debuffs (Black Cleaver armor reduction before penetration, Abyssal Mask +12 % magic
  damage) change the damage and the defender's EHP against that attacker (`item-effects.md`,
  *Enemy debuffs*).
- Ability damage: `abilityDamage` / `abilityDps` from `abilities.ts` with an `AbilityContext`
  whose `total` / `attackSpeed` are the attacker's combat stats and whose `target` is the defender.

## Ability target

The **Target** box of the abilities panel gets a selector: **Custom** (the manual armor /
MR / max HP inputs, default) or one of the enemies. With an enemy selected, armor, MR and
max HP come from that enemy's combat stats (shown, not editable); current HP % stays
editable. Removing the selected enemy switches back to Custom.

### Known simplifications

- Ability self-buffs (the "From abilities" column and combat stats) are always evaluated
  against the **Custom** target values, even when an enemy is the ability target. Using the
  selected setup could make a cycle (you target the enemy, the enemy targets you). This only
  matters for self-buffs that scale with the target's health, which are rare.
- The ability list in the editor uses the build's normal total (no situational effects,
  no ability buffs), as before. The matchup cards use the combat stats, so the same ability
  can show a higher number in a matchup card when situational effects or buffs are on.
- Lethality is flat (it does not scale with the attacker's level), as in `abilities.md`.

## Implementation

- `src/engine/buildSetup.ts`: `BuildSetup` (stable `id`: `you`, `enemy-N`), pure transitions
  (`changeRole`, `pickSetupItem`, `pickSetupChampion`, `addEnemy`, `removeEnemy`, which also
  resets targets that pointed at the removed enemy), `calculateSetup`, `setupBuffContribution`.
- `src/data/useSetupComputed.ts`: everything computed for one setup (build result, abilities,
  buff contribution, combat stats, matchup side). The page calls it a fixed 6 times (you + 5
  enemy slots), so every enemy is computed even when its tab is closed and the hook count never changes.
- `src/engine/matchup.ts`: `combatStats`, `ehpAgainst`, `autoAttackAgainst`, `abilityDamageRows`, `matchup(a, b)`.
- UI: `BuildEditor` (one setup, keyed by setup id), `MatchupPanel`, tab row in `BuildCalculator`.

## Not included

No full fight simulation (rotations, time-to-kill, burns and other non-attack item damage, champion
on-hit passives, Spellblade proc rate);
debuffs that build up over a fight (today they are at full strength); enemies are
not saved in the URL. See `TODO.md`.
