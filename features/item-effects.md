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
| Rod of Ages (6657) | Timeless | slider 0 – 10 stacks; DD: +10 health, +30 mana, +3 AP per stack. The level-up at 10 stacks is **not** modelled. |
| Heartsteel (3084) | Colossal Consumption | number input: procs. DD: each proc gives 10 % of (70 + 6 % max health) health = 7 + 0.6 % max health, applied proc by proc on the current max health (**approx.**: real procs happened at a lower max health) |
| Yun Tal Wildarrows (3032) | Practice Makes Lethal | slider: stacks 0 – max. W: 0.4 % (melee, max 63) / 0.2 % (ranged, max 125) crit per stack, capped at DD "up to 25%" |
| Dawncore (6621) | First Light | DD: 2 % heal & shield power and 15 AP per 100 % **bonus** base mana regen (all sources), pro-rated (**approx.**: wiki does not say if partial amounts count) |
| Swiftmarch (3170) | Noxian Fervor | DD: adaptive force = 5 % of total move speed (after soft caps); adaptive force → 1 AP or 0.6 AD (same adaptive type and ratio as the shards) |
| Spirit Visage (3065) | Boundless Vitality | DD: heals and shields **on you** ×1.25 (incoming modifier, multiplicative). The health regen part is not modelled. |
| Rabadon's Deathcap (3089) | Magical Opus | DD: total AP ×1.30, applied **last** |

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
| Hexdrinker (3155) | Lifeline | magic shield W: 110 – 280 (melee) / 82.5 – 210 (ranged) by level, approx. |
| Immortal Shieldbow (6673) | Lifeline | shield W: 400 – 700 (melee) / 320 – 560 (ranged) by level, approx. |
| Bloodthirster (3072) | Ichorshield | max shield W: 165 – 345 by level, approx. **Not** affected by heal & shield power or modifiers (wiki note) |
| Eclipse (6692) | Ever Rising Moon | shield W: 150 + 40 % bonus AD (melee) / 75 + 20 % (ranged) |
| Kaenic Rookern (2504) | Magebane | magic shield W: 15 % max health |
| Seraph's Embrace (3040) | Lifeline | shield W: 18 % **maximum** mana (no flat base since V25.10; 90 s cooldown, below 30 % health) |
| Fimbulwinter (3121) | Everlasting | shield W: 100 + 4.5 % **current** mana (current mana taken as full). Second toggle "Everlasting (more than one enemy nearby)" adds DD 80 % of that shield (`parseEverlastingCrowdBonus`, fallback W 80 %), off by default; both on = 1.8× |
| Locket of the Iron Solari (3190) | Devotion (active) | shield DD: 290 – 360 by level, approx. |
| Chainlaced Crushers (3173) | Noxian Persistence | magic shield W: 100 – 200 by level (approx.) + 8 % bonus health |
| Armored Advance (3174) | Noxian Endurance | physical shield W: 100 – 200 by level (approx.) + 8 % bonus health |
| Protoplasm Harness (2525) | Lifeline | W: +100 – 300 health by level (approx.); DD: +10 % move speed, +25 % tenacity. The heal is not modelled. |
| Actualizer (2522) | Mana Made Real (active) | W: +15 % + 0.5 % per 100 bonus mana ability damage **and** healing/shielding (own multiplicative modifier, same rules as HSP); DD: basic ability cooldowns progress 30 % faster |
| Overlord's Bloodmail (2501) | Retribution | DD: +10 % of total AD from other sources (max, at low health) |
| Endless Hunger (2517) | Feast | W: +15 % omnivamp |
| Riftmaker (4633) | Void Corruption | DD: +8 % damage; W: +10 % (melee) / 6 % (ranged) omnivamp |
| Blackfire Torch (2503) | Blackfire | DD: +4 % AP per enemy champion burned; slider 1 – 5 targets (default 1) |
| Spear of Shojin (3161) | Focused Will | DD: 3 % × 4 stacks = +12 % ability damage |
| Experimental Hexplate (3073) | Overdrive | W: +50 % / 25 % attack speed, +20 % / 10 % move speed (melee / ranged) |
| Bandlepipes (2524) | Fanfare | DD: +20 move speed; W: +30 % / 20 % attack speed |
| Terminus (3302) | Juxtaposition | W: Light 3 stacks × 6 / 7 / 8 armor and MR (levels 1–8 / 9–13 / 14+, breakpoints approx.); Dark 3 × 10 % = 30 % armor pen and magic pen |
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
Immortal Path), `basicCooldownProgression` (Actualizer 0.3). Several amps combine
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

Exception: Bloodthirster's Ichorshield max value is not scaled. Raw values use the **situational
total** stats (e.g. Maw's bonus AD including situational AD). A shield is listed only while its
effect is enabled.

Effective HP with shields (situational):

- physical: `(HP + all-damage shields + physical shields) / multiplier(armor)`
- magic: `(HP + all-damage shields + magic shields) / multiplier(MR)`

This assumes all enabled shields are up at the same time (best case).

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
- Engine helpers for the UI: `clampSlider(slider, v)` / `sliderValue(inputs, slider)` (floor,
  clamp, NaN → default) and `differs(a, b)` (decides whether a situational value is shown).
- The aside shows "normal → situational" for EHP, damage reduction, DPS and cooldowns whenever
  they differ, also when no StatBlock stat changes (e.g. Actualizer's cooldown progression).

## UI

- **Item passives** panel below Stacks (collapsible): sliders/inputs for stacking items in the build,
  then the permanent effects (summary), then the situational effects with checkboxes.
- Stat table: **Situational** and **Total (situational)** columns when any situational value ≠ 0.
- Aside: cooldown metrics, damage amps, a **Shields** list (raw → final) and EHP with shields.

## Not included yet

Damage-only passives (on-hit, Spellblade, burns), heals (Protoplasm Harness heal, Death's Dance),
damage reduction (Plated Steelcaps, Randuin's), enemy debuffs (Black Cleaver, Abyssal Mask),
Rod of Ages level-up, Spirit Visage health regen, item passives on the Items page.
Fully stacked tear items (Seraph's, Muramana, Fimbulwinter, Diadem of Songs) **are** included
(Wiki numbers read 2026-12-02, page history up to V26.01); see `data-loading.md` for how they are loaded.
