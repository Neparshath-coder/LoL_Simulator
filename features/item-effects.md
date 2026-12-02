# Feature: Item passives and actives (permanent, situational, shields)

> Status: implemented

## Purpose

Item stats from the `<stats>` block are only part of an item. Many passives and actives give
stats too (Sterak's Gage bonus AD, Rabadon's +30 % AP, Maw of Malmortius omnivamp and shield,
Actualizer ability damage and faster cooldowns). This feature models them in three groups:

| Group | Meaning | Where it shows |
|---|---|---|
| **Permanent** | Always on once the item is owned (or after stacking it up, e.g. Manaflow mana) | Added to the **From items** column and the normal total |
| **Situational** | Only on while a condition holds (Lifeline, in combat, after casting the ultimate, an active) | Own **Situational** column + **Total (situational)** column; each effect has a checkbox |
| **Shields** | Shields from items | Own list, scaled by heal & shield power and heal/shield modifiers, plus effective HP with shields |

Situational effects are modelled at **full strength** (max stacks, condition fully met), unless they
have their own slider.

## Data source (documented exception to "never hard-code patch data")

Data Dragon's passive text often has **empty number placeholders** (e.g. Sterak's "Gain bonus Attack
Damage.", Actualizer "you gain  increased Ability damage"). Rules:

1. If the Data Dragon text contains the number, it is **parsed** (plain text via `plainText`) and used.
2. Otherwise the **wiki constant** in `src/engine/itemEffects.ts` is used. These constants come from
   the League of Legends wiki (read 2026-12-01, wiki patch labels V26.x = Data Dragon 16.23).
3. Each effect line says where its numbers came from (`source: 'datadragon' | 'wiki'`).
4. Values given on the wiki only as "X – Y (based on level)" are interpolated **linearly over levels
   1–18** and marked **approx.** (the wiki does not give the per-level table).

Items are identified by Data Dragon item id. If the same item is in the build twice, its effect
counts once. When a patch changes a constant below, update the constant and this table.

## Permanent effects

| Item (id) | Effect | Numbers (DD = parsed from Data Dragon text, W = wiki constant) |
|---|---|---|
| Doran's Shield (1054) | health regen | DD: "Restore N Health every 5 seconds" → +N hpRegen |
| Doran's Ring (1056) | mana regen | DD: "Restore N Mana every second" → +5·N manaRegen (per 5 s) |
| Guardian's Horn (2051) | health regen | DD: "Restores N Health every 5 seconds" (ARAM-only: no longer in the item list, see `data-loading.md`; kept for the parser) |
| Guardian's Orb (3112) | mana regen | DD: "Restores N Mana every 5 seconds" (ARAM-only: no longer in the item list; kept for the parser) |
| any item | basic ability haste | DD: "Gain N Basic Ability Haste" (Spear of Shojin 25) |
| any item | ultimate ability haste | DD: "Gain N Ultimate Ability Haste" (Fiendhunter Bolts 30, Experimental Hexplate 30, Malignance 20) |
| any item | summoner spell haste | DD: "Gain N Summoner Spell Haste" (Ionian Boots 10, Crimson Lucidity 20) |
| Sterak's Gage (3053) | The Claws that Catch | W: bonus AD = 50 % **base** AD |
| Overlord's Bloodmail (2501) | Tyranny | DD: AD = 2.5 % **bonus** health |
| Riftmaker (4633) | Void Infusion | DD: AP = 2 % bonus health |
| Endless Hunger (2517) | Famine | W: ability haste = 5 + 13 % (melee) / 10 % (ranged) bonus AD |
| Manamune (3004) | Awe | W: bonus AD = 2 % **maximum** mana |
| Archangel's Staff (3003) | Awe | DD: AP = 1 % **bonus** mana |
| Winter's Approach (3119) | Awe | W: health = 15 % bonus mana |
| Whispering Circlet (2526) | Harmony | W: heal & shield power = 0.5 % per 100 bonus mana (fraction = 0.00005 × bonus mana; 300 mana → 1.5 %) |
| Muramana (3042) | Awe | DD: bonus AD = 2 % **maximum** mana (`parseMuramanaAwe`, fallback W 2 %). Shock (on-hit / ability damage) is not modelled |
| Seraph's Embrace (3040) | Awe | W: AP = 2 % **bonus** mana (DD text is an empty placeholder) |
| Fimbulwinter (3121) | Awe | W: health = 15 % bonus mana (same constant as Winter's Approach; DD placeholder) |
| Diadem of Songs (2530) | Harmony | W: heal & shield power = 0.5 % per 100 bonus mana (same constant as Whispering Circlet). Consonance (ally heal) is not modelled |
| Tear, Archangel's, Manamune, Winter's Approach, Whispering Circlet | Manaflow | slider per item: bonus mana 0 – 360 (DD "up to 360" / "at 360 max Mana"). The fully stacked versions have no slider (their 1000 mana is already in the item stats) |
| Warmog's Armor (3083) | Warmog's Vitality | DD: health = 12 % of bonus health **from item stats** (not from passives) |
| Rod of Ages (6657) | Timeless | slider 0 – 10 stacks; DD: +10 health, +30 mana, +3 AP per stack. At max stacks the champion gains a level (see *Rod of Ages level-up*). |
| Heartsteel (3084) | Colossal Consumption | number input: procs. DD: each proc gives 10 % of (70 + 6 % max health) health = 7 + 0.6 % max health, applied proc by proc on the current max health (**approx.**: real procs happened at a lower max health) |
| Yun Tal Wildarrows (3032) | Practice Makes Lethal | slider: stacks 0 – max. W: 0.4 % (melee, max 63) / 0.2 % (ranged, max 125) crit per stack, capped at DD "up to 25%" |
| Dawncore (6621) | First Light | DD: 2 % heal & shield power and 15 AP per 100 % **bonus** base mana regen (all sources), pro-rated (**approx.**: wiki does not say if partial amounts count) |
| Swiftmarch (3170) | Noxian Fervor | DD: adaptive force = 5 % of total move speed (after soft caps); adaptive force → 1 AP or 0.6 AD (same adaptive type and ratio as the shards) |
| Spirit Visage (3065) | Boundless Vitality | DD: heals and shields **on you** ×1.25 (incoming modifier, multiplicative). W: the same 25 % also multiplies total health regen (see *Spirit Visage health regen*). |
| Rabadon's Deathcap (3089) | Magical Opus | DD: total AP ×1.30, applied **last** |
| Plated Steelcaps (3047) | Plating | DD "Reduces incoming damage from Attacks by 10%" → `attackDamageReduction` 0.10 (see *Damage reduction*) |
| Randuin's Omen (3143) | Resilience | DD "Receive 30% less damage from Critical Strikes" → `critDamageReduction` 0.30 |
| Warden's Mail (3082) | Rock Solid | W: `attackFlatReduction` 15 per attack, at most `attackFlatReductionCap` 20 % of the attack (DD text is a placeholder) |

Melee/ranged: same rule as `stacks.md` (base attack range ≤ 250 = melee).

New stats (added to `StatBlock`, unvalued for gold efficiency): `basicAbilityHaste`,
`ultimateAbilityHaste`, `summonerSpellHaste`. Because these exist now, the runes Legend: Haste
(basic ability haste) and Ultimate Hunter (ultimate ability haste) are modelled too.

### Order of computation (permanent)

1. `pre` = base + item stats + runes + stacks.
2. Flat and slider effects (regen, hastes, Manaflow mana, Rod of Ages, Heartsteel is step 4, Yun Tal crit).
3. Mana based: Winter's Approach health, Manamune AD, Archangel's AP, Whispering Circlet HSP.
4. Health: Warmog's (item-stat health only), then Heartsteel procs (on max health so far).
5. Health based: Overlord's AD, Riftmaker AP. Sterak's AD (base AD).
6. AD based: Endless Hunger ability haste (bonus AD after step 5).
7. Dawncore.
8. Role quest rewards (Mid bonus AD/AP see the AD/AP from passives; Endless Hunger does **not**
   see the Mid bonus AD — approximation).
   Then Spirit Visage: total `hpRegen` × (1 + parsed Boundless Vitality, 25 %).
9. Move speed (soft caps), then Swiftmarch adaptive force.
10. Rabadon's: total AP × 1.30 (includes the Mid bonus: both are multiplicative on total AP).

The permanent passive stats are added to the **From items** column. The item column therefore
means "item stats + permanent item passives".

## Situational effects

Each has a checkbox (default **on**, except where noted). The whole pipeline above is run a second
time with the enabled situational effects, so percentage effects (Rabadon's, Overlord's) also apply
to situational stats. `Situational` column = situational total − normal total.

| Item (id) | Effect | Numbers |
|---|---|---|
| Maw of Malmortius (3156) | Lifeline | DD: +10 % omnivamp; magic shield W: 200 + 150 % bonus AD (melee) / 150 + 112.5 % (ranged) |
| Sterak's Gage (3053) | Lifeline | shield W: 60 % bonus health |
| Hexdrinker (3155) | Lifeline | magic shield CD: 110 – 280 (melee) / 82.5 – 210 (ranged) by level (see *Level-scaled values*) |
| Immortal Shieldbow (6673) | Lifeline | shield CD: 400 – 700 (melee) / 320 – 560 (ranged) by level (see *Level-scaled values*) |
| Bloodthirster (3072) | Ichorshield | max shield CD: 165 – 315 by level (see *Level-scaled values*). **Not** affected by heal & shield power or modifiers (wiki note) |
| Eclipse (6692) | Ever Rising Moon | shield W: 150 + 40 % bonus AD (melee) / 75 + 20 % (ranged) |
| Kaenic Rookern (2504) | Magebane | magic shield W: 15 % max health |
| Seraph's Embrace (3040) | Lifeline | shield W: 18 % **maximum** mana (no flat base since V25.10; 90 s cooldown, below 30 % health) |
| Fimbulwinter (3121) | Everlasting | shield W: 100 + 4.5 % **current** mana (current mana taken as full). Second toggle "Everlasting (more than one enemy nearby)" adds DD 80 % of that shield (`parseEverlastingCrowdBonus`, fallback W 80 %), off by default; both on = 1.8× |
| Locket of the Iron Solari (3190) | Devotion (active) | shield DD: 290 – 360 by level (curve: see *Level-scaled values*) |
| Chainlaced Crushers (3173) | Noxian Persistence | magic shield CD: 90 – 190 by level + 8 % bonus health |
| Armored Advance (3174) | Noxian Endurance | physical shield CD: 90 – 190 by level + 8 % bonus health |
| Protoplasm Harness (2525) | Lifeline | CD: +100 – 300 health by level; DD: +10 % move speed, +25 % tenacity; heal (see *Heals*) |
| Death's Dance (6333) | Defy (takedown) | default **off**; heal W: 75 % bonus AD over 2 s (see *Heals*) |
| Black Cleaver (3071) | Carve (full stacks) | DD "6% … (stacks 5 times)" → `targetArmorReduction` 0.30 (see *Enemy debuffs*) |
| Abyssal Mask (8020) | Unmake | DD "take 12% more magic damage" → `targetMagicDamageTaken` 0.12 (enemies within 700 units, assumed in range) |
| Frozen Heart (3110) | Winter's Caress | DD "Reduce the Attack Speed of nearby champions by 20%" → `targetAttackSpeedSlow` 0.20 |
| Actualizer (2522) | Mana Made Real (active) | W: +15 % + 0.5 % per 100 bonus mana ability damage **and** healing/shielding (own multiplicative modifier, same rules as HSP); DD: basic ability cooldowns progress 30 % faster |
| Overlord's Bloodmail (2501) | Retribution | DD: +10 % of total AD from other sources (max, at low health) |
| Endless Hunger (2517) | Feast | W: +15 % omnivamp |
| Riftmaker (4633) | Void Corruption | DD: +8 % damage; W: +10 % (melee) / 6 % (ranged) omnivamp |
| Blackfire Torch (2503) | Blackfire | DD: +4 % AP per enemy champion burned; slider 1 – 5 targets (default 1) |
| Spear of Shojin (3161) | Focused Will | DD: 3 % × 4 stacks = +12 % ability damage |
| Experimental Hexplate (3073) | Overdrive | W: +50 % / 25 % attack speed, +20 % / 10 % move speed (melee / ranged) |
| Bandlepipes (2524) | Fanfare | DD: +20 move speed; W: +30 % / 20 % attack speed |
| Terminus (3302) | Juxtaposition | W: Light 3 stacks × 6 / 7 / 8 armor and MR (levels 1–10 / 11–13 / 14+, CD); Dark 3 × 10 % = 30 % armor pen and magic pen |
| Jak'Sho, The Protean (6665) | Voidborn Resilience | DD: +30 % bonus armor and bonus MR |
| Force of Nature (4401) | Steadfast | DD: +70 MR, +6 % move speed |
| Voltaic Cyclosword (6699) | Firmament | W: +15 (melee) / 12 (ranged) lethality |
| Youmuu's Ghostblade (3142) | Haunt (out of combat) | W: +20 / 10 move speed |
| Youmuu's Ghostblade (3142) | Wraith Step (active) | W: +20 % / 15 % move speed |
| Mercurial Scimitar (3139) | Quicksilver (active) | W: +50 % move speed |
| Phage (3044), Black Cleaver (3071) | Rage / Fervor | W: +20 / 10 move speed |
| Trinity Force (3078) | Quicken | DD: +20 move speed |
| Crimson Lucidity (3171) | Noxian Haste | W: +10 % / 8 % move speed |
| Guinsoo's Rageblade (3124) | Seething Strike | DD: 8 % × 4 = +32 % attack speed |
| Yun Tal Wildarrows (3032) | Flurry | DD: +30 % attack speed |
| Rapid Firecannon (3094) | Sharpshooter | DD: +35 % attack range, capped at +150 (W) |
| Stormrazor (3095) | Bolt | DD: +45 % move speed |
| Dead Man's Plate (3742) | Shipwrecker | DD: up to +20 move speed |
| Staff of Flowing Water (6616) | Rapids | DD: +40 AP, +15 ability haste |
| Ardent Censer (3504) | Sanctify | DD: +25 % attack speed |
| Immortal Path (3168) | above half health | DD: +4 % damage (default on) |
| Immortal Path (3168) | below half health | DD: heals and shields on you ×1.12 (default **off**; Lifeline shields trigger below 30 % health, so turn it on for them) |
| Haunting Guise (3147), Liandry's Torment (6653) | Madness / Suffering | DD: up to +6 % damage |
| Hexoptics C44 (2523) | Magnification, Arcane Aim | DD: up to +10 % attack damage; +100 attack range |
| Elixir of Iron (2138) | consumable (from the elixir slot, see `build-calculator.md`) | DD: +300 health, +25 % tenacity |
| Elixir of Sorcery (2139) | consumable | DD: +50 AP, +15 % mana regen (counted as base mana regen %, approx.) |
| Elixir of Wrath (2140) | consumable | DD: +30 AD (physical vamp is not a stat, not modelled) |

## Extra (non-StatBlock) values

`ExtraStats` (fractions): `damageAmp`, `abilityDamageAmp`, `attackDamageAmp`,
`healShieldAmp` (outgoing and self, e.g. Actualizer), `incomingHealShieldAmp` (Spirit Visage,
Immortal Path), `basicCooldownProgression` (Actualizer 0.3), `lowHealthHealShieldAmp` (Revitalize),
defender reductions `attackDamageReduction`, `critDamageReduction`, `attackFlatReduction`,
`attackFlatReductionCap`, and enemy debuffs `targetArmorReduction`, `targetMagicDamageTaken`,
`targetAttackSpeedSlow`. The same item counts once; different items with the same extra combine
multiplicatively like the amps (flat reduction: the largest value). Several amps combine
**multiplicatively**: total = Π(1 + x) − 1.

Derived cooldown metrics (normal and situational):

- Basic ability cooldown reduction = `1 − 100 / (100 + AH + basicAH) / (1 + progression)`
- Ultimate cooldown reduction = `1 − 100 / (100 + AH + ultimateAH)`
- Summoner spell cooldown reduction = `1 − 100 / (100 + summonerSpellHaste)`

## Shields

Wiki rules (Heal and shield power, Shield, Spirit Visage, Immortal Path, Actualizer pages):

- Heal & shield power (HSP) increases **self** and outgoing shields; HSP sources add up.
- Incoming/self modifiers (Spirit Visage 25 %, Immortal Path 12 %) and Actualizer stack
  **multiplicatively** with HSP and with each other.
- All item shields here are self shields, so:

```
final = raw × (1 + HSP) × (1 + healShieldAmp) × Π(1 + incoming modifiers)
```

**Revitalize low-health bonus.** If the rune page contains Revitalize, shields marked
`lowHealth` get one more factor `× (1 + revitalizeLowHealthAmp)` (DD rune text, 10 %). The wiki
(Revitalize page, read 2026-12-02): "Revitalize's bonus 10% stacks multiplicatively with Heal
Power"; self shields count; the condition is "below 40 % of maximum health". `lowHealth` shields are
the ones whose trigger is at or below the parsed threshold: all **Lifeline** shields (Maw of
Malmortius, Sterak's Gage, Hexdrinker, Immortal Shieldbow, Seraph's Embrace; they trigger below
30 %). Other shields (Bloodthirster, Eclipse, Kaenic Rookern, Locket, Fimbulwinter, boots) can be
cast at any health and do **not** get the bonus. The wiki notes a shield recursion bug (16.025 %
instead of 15.5 %); it is not modelled. The extra is stored as `ExtraStats.lowHealthHealShieldAmp`
(from the rune page; 0 without Revitalize) and the shield line shows it in its breakdown.

```
final (lowHealth) = raw × (1 + HSP) × (1 + healShieldAmp) × Π(1 + incoming modifiers) × (1 + lowHealthHealShieldAmp)
```

Exception: Bloodthirster's Ichorshield max value is not scaled. Raw values use the **situational
total** stats (e.g. Maw's bonus AD including situational AD). A shield is listed only while its
effect is enabled.

Effective HP with shields (situational):

- physical: `(HP + all-damage shields + physical shields) / multiplier(armor)`
- magic: `(HP + all-damage shields + magic shields) / multiplier(MR)`

This assumes all enabled shields are up at the same time (best case).

## Heals

Self heals from items get their own **Heals** list in the aside (`BuildResult.heals`, same line shape
as shields: `{ id, itemName, name, raw, final, lowHealth }`). A heal is listed only while its effect is
enabled. Scaled like a self shield (same `shieldFinal`):

```
final = raw × (1 + HSP) × (1 + healShieldAmp) × Π(1 + incoming modifiers) [× (1 + lowHealthHealShieldAmp) if lowHealth]
```

| Item (id) | Effect | Numbers |
|---|---|---|
| Protoplasm Harness (2525) | Lifeline (the existing effect) | CD: 100 – 400 by level (linear 1–18) + 175 % bonus armor + 175 % bonus MR, over 5 s. `lowHealth` (Revitalize applies). DD text has empty placeholders. |
| Death's Dance (6333) | Defy (new situational effect, default **off**) | W: 75 % bonus AD over 2 s |

EHP with shields and heals (situational, new metrics `ehpPhysicalWithShieldsAndHeals` /
`ehpMagicWithShieldsAndHeals`): heals are added to the health pool like shields (best case: the whole
heal lands during the fight). The "with shields" metrics stay unchanged.

Not modelled: Death's Dance Ignore Pain (it **delays** 30 % / 10 % of damage as a 3 s bleed, it does
not reduce it), Rod of Ages Eternity (depends on mana spent), life steal / omnivamp heals.

## Damage reduction (you as the defender, used in matchups)

Plated Steelcaps, Randuin's Omen and Warden's Mail are permanent effects (table above). Auto attack
damage against a defender, per hit, computed separately for a normal and a critical hit, then
averaged by crit chance `c`:

```
raw          = AD   (normal)   |   AD × critDamage × (1 − critDamageReduction)   (crit)
afterArmor   = raw × multiplier(armor after reduction and penetration)
afterRock    = afterArmor − min(attackFlatReduction, attackFlatReductionCap × afterArmor)
final        = afterRock × (1 − attackDamageReduction)
perHitAfter  = (1 − c) × final(normal) + c × final(crit)
```

Order follows the wiki (Resilience on the whole crit instance, Rock Solid on the post-mitigation
damage and at most 20 % of it, Plating multiplicative; wiki pages read 2026-12-02). The reductions
apply to auto attacks only, not to abilities. The "before armor" values (`perHit`, `dps`) stay
unreduced. Without any reduction the result equals the old formula.

## Enemy debuffs (you as the attacker, used in matchups)

Black Cleaver, Abyssal Mask and Frozen Heart are situational effects (default **on**, full strength
from the first hit). In a matchup where A attacks B:

- **Carve** (A's): B's armor × (1 − reduction) **before** A's percent armor penetration and lethality
  (game order: reduction, then penetration). Only when B's armor is positive. Applies to A's auto
  attacks, A's physical ability damage and B's physical "EHP against A".
- **Unmake** (A's): A's magic ability damage after MR × 1.12; B's magic EHP against A ÷ 1.12.
- **Winter's Caress** (B's, as defender): A's attacks per second × (1 − 0.20), then the attack speed
  cap again (approx.: the order of cripple and cap is not documented). Applies to A's auto attack DPS
  against B.

Building Carve stacks up over a fight is still in `TODO.md`. Grievous Wounds, Thornmail damage and
the old Abyssal MR reduction are not modelled.

## Rod of Ages level-up

DD "Upon reaching max stacks, gain a level." When the Timeless slider is at max stacks and the item
text still says so (`parseRodOfAgesLevelUp`), the champion's **effective level** is
`min(level + 1, maxLevelForRole(role, quest))` (wiki: the level-up keeps the XP and does not raise the
level cap). The effective level is used for everything that depends on the level (base stats,
level-scaled effects, runes, shields, heals); `BuildResult.level` is the effective level and
`BuildResult.levelBonus` is 1 (else 0). The UI shows "Level 11 (+1 Rod of Ages)". Ability ranks are
not changed (they are chosen by the user). If the text no longer says "gain a level", nothing
happens.

## Spirit Visage health regen

Wiki: "Increases all healing and shielding received as well as health regeneration by 25%" (the DD
text only names heals and shields). The same parsed 25 % (`parseBoundlessVitality`) multiplies the
**total** health regen (base + bonus + flat) after step 8 of the permanent order. Check: with its
own +100 % base health regen, the champion gets (1 + 1) × 1.25 = 2.5 × base regen = "+150 %", as
the wiki note says.

## Level-scaled values (exact curves)

Item numbers that grow with the champion level follow one of two curve types in the game files
(Community Dragon `game/items.cdtb.bin.json`, `mItemCalculations`, patch 16.23, read 2026-12-02). The
engine has one pure function per type in `itemEffects.ts`:

```
byLevelInterpolation(start, end, level)            ByCharLevelInterpolationCalculationPart
  = start + (end − start) × (level − 1) / 17        (linear 1 → 18)

byLevelBreakpoints(level1, breakpoints, level)     ByCharLevelBreakpointsCalculationPart
  = level1 + Σ over breakpoints with b.level ≤ level:
        b.perLevel   × (level − b.level + 1)        ("mBonusPerLevelAtAndAfter": every level from b.level on)
      + b.additional                                ("mAdditionalBonusAtThisLevel": one step at b.level)
```

Levels 19–20 (Top role quest): breakpoints simply keep counting levels; interpolation keeps its
slope past 18 (the game's default `mScalePastDefaultMaxLevel`; approx., not checked in game).
Ranged multipliers come from the same records.

| Item (id) | Value | Curve (game data) | Level 1 / 9 / 18 |
|---|---|---|---|
| Hexdrinker (3155) | Lifeline shield | interpolation 110 → 280, ranged × 0.75 | 110 / 190 / 280 |
| Protoplasm Harness (2525) | Lifeline health / heal | interpolation 100 → 300 (health), 100 → 400 (heal) | 100 / 194.1 / 300 |
| Immortal Shieldbow (6673) | Lifeline shield | 400, +30 per level from 9, ranged × 0.8 | 400 / 430 / 700 |
| Bloodthirster (3072) | Ichorshield max | 165, +15 per level from 9 | 165 / 180 / 315 |
| Locket of the Iron Solari (3190) | Devotion shield | 290, +7 per level from 9 | 290 / 297 / 360 |
| Chainlaced Crushers (3173), Armored Advance (3174) | Noxian shield base | 90, +10 per level from 9 (+ 8 % bonus health) | 90 / 100 / 190 |
| Kraken Slayer (6672) | Bring It Down proc | 150, +5 per level from 9, ranged × 0.8 | 150 / 155 / 200 |
| Terminus (3302) | Light armor / MR per stack | 6, +1 at level 11, +1 at level 14 | 6 / 6 / 8 |

Where Data Dragon prints the range (Locket "290 - 360"), the ends are still parsed from the text and
only the **shape** comes from the table (level-1 value = min, per-level bonus = (max − min) / 10 from
level 9). All other numbers are constants in `WIKI` (documented exception, CLAUDE.md rule 2), each
with a comment naming the game-data record. These replace the older wiki numbers, which were out of
date: Bloodthirster 165 – 345, Noxian boots 100 – 200, Kraken 150 – 210 / 120 – 168, Terminus steps
at 9 / 14. Every line that used a level curve loses its "approx." flag (except at levels 19–20).

## On-hit damage (item passives on auto attacks)

Bonus damage that item passives add to **each** auto attack, with its damage type. Pure functions in
`src/engine/onHit.ts`; wiki constants (W) live in `itemEffects.ts` like the other item numbers (wiki
pages read 2026-12-02, patch history up to V26.21).

| Item (id) | Passive | Per attack | Type | Source |
|---|---|---|---|---|
| Recurve Bow (1043) | Sting | 15 | physical | DD "Attacks deal 15 bonus physical damage" |
| Guinsoo's Rageblade (3124) | Wrath | 30 | magic | DD "Attacks deal 30 bonus magic damage" |
| Wit's End (3091) | Fray | 45 | magic | W (DD placeholder) |
| Nashor's Tooth (3115) | Icathian Bite | 15 + 15 % AP | magic | W |
| Terminus (3302) | Shadow | 30 + 10 % bonus AD + 10 % AP | magic | W |
| Blade of the Ruined King (3153) | Mist's Edge | 9 % (melee) / 6 % (ranged) of the target's **current** health | physical | W (no cap on champions) |
| Titanic Hydra (3748) | Cleave (on-hit part) | 1 % (melee) / 0.5 % (ranged) of **your** max health | physical | W (the cone and the active are not modelled) |
| Muramana (3042) | Shock (on-hit part) | 1.2 % of your max mana | physical | W (champions only; the ability part is not modelled) |
| Kraken Slayer (6672) | Bring It Down | every **third** attack: 150 – 200 (melee) / 120 – 160 (ranged) by level (CD, see *Level-scaled values*), +0 – 75 % by the target's missing health (linear in missing health %) | physical | W |

Rules:

- One line per item (the same item twice counts once, like other unique passives).
- Kraken Slayer: two attacks build stacks, the third consumes them, so its average per attack is
  `proc / 3`. The line shows the proc and the average.
- Guinsoo's Phantom Hit: when the Seething Strike effect is enabled (fully stacked), two attacks build
  Phantom stacks and the third applies on-hit effects once more. Average on-hit per attack × **4/3**
  for every line except Kraken Slayer (wiki: Kraken's empowered hit is not applied twice) and
  Spellblade.
- On-hit damage is **not** multiplied by crits (approx.: the wiki has no general rule; no listed item
  says its on-hit can crit).
- Target-dependent lines (BotRK, Kraken missing health) use the target's max health and current
  health %: in the build calculator the **Custom** ability target (or the enemy selected there), in a
  matchup the defender's combat HP at 100 % (then BotRK = 9 % / 6 % of max HP, Kraken +0 %).
- Melee / ranged: same rule as `stacks.md` (base attack range ≤ 250 = melee).

Damage after resists (matchups): physical on-hit × the same armor multiplier as the attack (after
Carve, penetration, lethality); magic on-hit × the MR multiplier (after magic penetration) × (1 + Unmake).
The defender's Plated Steelcaps, Warden's Mail and Randuin's do **not** reduce on-hit damage (wiki:
Plating excludes on-hit effects; Rock Solid and Resilience apply to the attack itself).

```
onHitAvg      = Σ lines (Kraken / 3) × (4/3 if Phantom Hit, Kraken excluded)
perHitWithOn  = perHit (attack, crit-averaged) + onHitAvg                      (before resists)
perHitAfter   = attack after armor and reductions (see Damage reduction) + Σ on-hit after its resist
dps           = per hit × attacks per second (Frozen Heart slowed in matchups)
```

### Spellblade

Shown **separately** as damage per proc, not added to auto attack DPS (how often it procs depends on how
often you cast abilities; see `BADIDEAS.md`). Only one Spellblade item can be bought (`itemRules.ts`).
Cooldown 1.5 s (shown).

| Item (id) | Per proc | Type |
|---|---|---|
| Sheen (3057) | 100 % base AD | physical |
| Trinity Force (3078) | 200 % base AD | physical |
| Iceborn Gauntlet (6662) | 150 % base AD | physical |
| Bloodsong (3877) | 100 % base AD | physical |
| Essence Reaver (3508) | 125 % base AD + 50 × crit chance (wiki "+0–50 based on crit chance", linear approx.) | physical |
| Lich Bane (3100) | 75 % base AD + 45 % AP | magic |
| Dusk and Dawn (2510) | 75 % base AD + 10 % AP | magic |

The proc is shown raw and, in matchups, after the matching resist (magic × Unmake), not crit
modified. Not modelled: the extra effects of the proc (Lich Bane attack speed, Iceborn slow field,
Bloodsong damage amp, Essence Reaver mana, Dusk and Dawn heal and its repeated on-hit effects).

Not modelled at all: Statikk Shiv Electrospark and Runaan's Hurricane bolts (multi-target, energize
rate), Tiamat-line Cleave splash, Ardent Censer / Dream Maker on-hit (granted to allies), Doran's /
Tear "Helping Hand" (minions only), Umbral Glaive (wards / out of sight), Muramana Shock on abilities,
champion on-hit passives (see `TODO.md`).

## Engine API

- `src/engine/itemEffects.ts`: constants, parsers (return `null` on no match), effect definitions,
  `ItemEffectInputs = { sliders: Record<string, number>, enabled: Record<string, boolean> }`,
  `emptyItemEffectInputs()`, `itemEffectSliders(items, champion)`.
- `calculateBuild(champion, level, items, runePage?, stacks?, role?, itemEffects?)` adds to
  `BuildResult`: `itemEffects` (lines: `{ id, itemName, name, kind: 'permanent' | 'situational',
  enabled, summary, source, approx }`), `extras`, `situational`, `situationalTotal`,
  `situationalExtras`, `situationalAttackSpeed`, `shields` (`{ id, itemName, name, type: 'all' |
  'physical' | 'magic', raw, final, scaled }`), `situationalDerived` (EHP, EHP with shields, DPS) and
  cooldown metrics. `items` now includes permanent passives (see above).

Implementation details:

- Effect ids look like `3053:claws`; slider ids are `manaflow:<itemId>`, `rodOfAges`, `heartsteel`
  (number input, 0 – 100 procs), `yunTal`, `blackfire`.
- `derived` and `situationalDerived` both carry the three cooldown reductions;
  `situationalDerived` also has `ehpPhysicalWithShields` / `ehpMagicWithShields`.
- `extras` = permanent only; `situationalExtras` = permanent + enabled situational.
- Blackfire multiplies the AP so far (AP × 4 % × targets) just before Rabadon's. Jak'Sho scales
  bonus armor/MR (current − base). Rapid Firecannon range = min(150, 35 % × current range).
- Rengar's % bonus AD (stacks) is computed before the passives, so it does not see passive AD
  (approximation).
- Omitting the 7th argument uses `emptyItemEffectInputs()` (defaults), so passives still apply.
- `BuildResult.situationalAttackSpeedDelta` = situational − normal attacks per second.
- Heals: `HealLine`, `computeHeals`, `healTotal`. Spirit Visage's regen factor is an `EffectDef.regenMult`
  field (`hpRegenMultiplier`), not an `ExtraStats` value. Rod of Ages: `rodOfAgesLevelUp`; the
  ability panel validates ranks against the **chosen** level, the ability context uses the effective
  level. At the role's level cap `levelBonus` is 0.
- Matchups: `MatchupSide.extras` (from `situationalExtras`) is optional; `autoAttackAgainst` /
  `ehpAgainst` take optional extras, so callers without them get the old results. Unmake reaches
  ability damage through the optional `AbilityContext.targetMagicDamageTaken`. Frozen Heart:
  `min(attack speed cap, APS × (1 − slow))`, applied only to `dpsAfterArmor`.
- On-hit (`src/engine/onHit.ts`): `onHitLines(items, attacker, melee, level, phantomHit, target?)` →
  `{ lines: OnHitLine[], physical, magic, total }` (lines `{ itemId, itemName, name, damageType,
  perHit, avgPerHit }`); `phantomHitActive(items, inputs)` (Guinsoo's bought and `3124:seething` on);
  `spellbladeProc(items, attacker)` (highest raw proc if several); `onHitAfterResist` /
  `procAfterResist` apply the physical / magic multipliers. Recurve Bow / Guinsoo's numbers come from
  `parseOnHitBonus`; the rest from `WIKI` and the `SPELLBLADE` table in `itemEffects.ts`. Without a
  target, BotRK has no line and Kraken assumes a full-health target.
- `calculateBuild(..., itemEffects?, onHitTarget?)` fills `BuildResult.onHit` (`OnHitMetrics`: lines,
  `onHitPerHit`, `attackPerHit`, `autoAttackDpsWithOnHit` before resists, `spellblade`, and `vsTarget`
  after resists or `null`) against the Custom target; the build editor recomputes `onHitMetrics(...)`
  when an enemy is selected as target. Kraken uses the effective level (Rod of Ages).
- Matchups: `makeSide(..., onHit?)`; `autoAttackAgainst(..., onHit?)` keeps `perHit`, `dps`,
  `perHitAfterArmor`, `dpsAfterArmor` unchanged and adds `onHitPerHit`, `onHitAfterResist`,
  `perHitWithOnHit`, `dpsWithOnHit`, `fractionOfHpWithOnHit`; `MatchupDirection` adds `onHitLines`
  and `spellblade` (`SpellbladeDamage`: per proc before / after resist, cooldown, fraction of HP).
- Engine helpers for the UI: `clampSlider(slider, v)` / `sliderValue(inputs, slider)` (floor,
  clamp, NaN → default) and `differs(a, b)` (decides whether a situational value is shown).
- The aside shows "normal → situational" for EHP, damage reduction, DPS and cooldowns whenever
  they differ, also when no StatBlock stat changes (e.g. Actualizer's cooldown progression).

## UI

- **Item passives** panel below Stacks (collapsible): sliders/inputs for stacking items in the build,
  then the permanent effects (summary), then the situational effects with checkboxes.
- Stat table: **Situational** and **Total (situational)** columns when any situational value ≠ 0.
- Aside: cooldown metrics, damage amps, damage reductions and enemy debuffs, a **Shields** list
  (raw → final), a **Heals** list, EHP with shields and EHP with shields and heals.
- Level: "(+1 Rod of Ages: level N)" next to the level slider, in the stat table header and on the
  matchup card.

## Not included yet

Burns and other non-attack damage passives, the on-hit items listed as not modelled above, reading
the level curves from Community Dragon at runtime (see `TODO.md`).
Fully stacked tear items (Seraph's, Muramana, Fimbulwinter, Diadem of Songs) **are** included
(Wiki numbers read 2026-12-02, page history up to V26.01); see `data-loading.md` for how they are loaded.
