# TODO — ideas not yet implemented

Ideas move out of this file when they are implemented (documented in `features/`) or
rejected (moved to `BADIDEAS.md` with the reason).

## Later

- [ ] Include the role and its "Quest completed" flag in shareable build URLs
- [ ] Lane positions (Top/Jungle/…) in the champion picker; Data Dragon only has classes (Fighter, Mage, …), so this needs another source
- [ ] Exact Health Scaling shard / level-scaled rune values per level and at levels 19–20 (currently linear 1–18, level-18 value at 19–20; the game data only has min/max, the curve is in a compiled script)

- [ ] Better item selection in the build calculator: copy / paste items (single slots or a whole build) between slots and between your setup and the enemy setups
- [ ] Focus trap in the modals (item shop, champion picker): Tab can currently leave the dialog
- [ ] Component tests for the UI (only the engine and data layers have tests)

- [ ] Compare two builds side by side
- [ ] Compare two champions at the same level ("who has more armor at level 9?")
- [ ] Rankings: "highest base AD at level 18", "tankiest level 1" across all champions
- [ ] Stat-per-level charts (line chart of a stat from level 1 to 18)
- [ ] Shareable build URLs (encode champion/level/items in the query string)
- [ ] Patch selector (load an older Data Dragon version) and patch-to-patch diff
- [ ] Champion on-hit passives (Vayne Silver Bolts, Kai'Sa Plasma, Varus Blight, …) added to auto-attack DPS and matchups, like item on-hit damage
- [ ] Muramana Shock on ability damage (4 % / 3 % max mana once per cast vs champions) in ability rows
- [ ] Statikk Shiv / Runaan's Hurricane multi-target damage, Spellblade side effects (Lich Bane attack speed, Bloodsong damage amp, Dusk and Dawn repeat on-hit)
- [ ] Read item level curves (`mItemCalculations`) from Community Dragon at runtime instead of constants; `items.cdtb.bin.json` is 16 MB, so this needs a smaller extract (e.g. a build-time script) first
- [ ] Include item passive sliders and situational toggles in shareable build URLs
- [ ] Level-scaled attack range from champion passives (Tristana Draw a Bead grows with level, Kayle Divine Ascent range increase at level 6+); Data Dragon's `attackrange` is only the level-1 value, so the passive numbers need to be parsed or documented as constants
- [ ] Exact Rengar trophy bonus AD table (wiki and Community Dragon only give 1 % – 36 %; currently (n+1)² %)
- [ ] Read Bel'Veth / Sion passive values at runtime from the lazily loaded Community Dragon champion bin instead of constants in `stacks.ts`
- [ ] Include kills/assists and rune stacks in shareable build URLs
- [ ] Include the rune page in shareable build URLs
- [ ] Effective HP against an enemy's damage mix (weight physical / magic / true by their AA + ability DPS split)
- [ ] Include enemy setups in shareable build URLs
- [ ] "Copy my build" button for an enemy setup (start an enemy from your current build)
- [ ] Model Black Cleaver Carve and Bloodletter's Curse Vile Decay as real resist **reduction** that builds up over a fight (not the full effect from the first hit); today they only count toward the one-percent-penetration-item limit
- [ ] Apply your own enemy debuffs (Black Cleaver Carve, Abyssal Mask Unmake) to the **Custom** ability target in the build calculator too (today only matchups use them)
- [ ] Health regen from runes / role / stacks in total `hpRegen` (today only base, base regen % and item regen are summed, so Spirit Visage's ×1.25 misses them)
- [ ] Teammates in matchups: add allies whose items/abilities debuff the enemy (Black Cleaver shred, Abyssal Mask, Imperial Mandate, ...) and apply those effects to the damage you deal
- [ ] Hand-written corrections for abilities the generic Community Dragon parser shows as "unparsed" (e.g. `src/engine/abilityOverrides.ts`, documented with wiki source)
- [ ] Include ability ranks, target inputs and ability buff toggles in shareable build URLs
- [ ] Real form names from a Community Dragon locale file (form labels are guessed from tooltips / spell names)
- [ ] Transformation ability fixes (Nidalee, Jayce, Elise, Gnar, Shyvana, Kayn, …):
  - [ ] Form switch toggle: pick the active form (e.g. Human / Cougar) and show and evaluate only that form's abilities (values, DPS) instead of all forms at once
  - [ ] Form stat changes: apply the stats a transformation gives (Jayce / Nidalee attack range, Gnar Mega stats, Shyvana dragon form, Kayn) to the build
  - [ ] Wrong form data: wrong form labels (Jayce W, some Yuumi / Karthus variants) and forms without Data Dragon text (e.g. Cougar spells: no tooltip, guessed damage types)
  - [ ] Recasts vs forms: list recasts (Aatrox Q2/Q3) separately from real transformations; both are currently shown as forms
- [ ] Aphelios weapon on-hit effects (the game data has no on-hit text)
- [ ] Understand Community Dragon `mStat` 13-16 (Kindred W, Zac costs, Ekko W, Olaf W)
- [ ] Ability fixes (open issues from the abilities review, see `features/abilities.md`):
  - [ ] Glued value names from `prettyName` ("Msincrease", "Rdamage", "Addamage", "Total shield ing", "Packmatefrenzy max count ers"): extend the known-word list (ms, as, ad, ap, cd, q, r, on, ...) and fix splits inside words like "shielding" / "counters"
  - [ ] Mutually exclusive variants are summed into "Damage per cast" (Heimerdinger R, Hwei Q, Nidalee R pounce / swipe / takedown)
  - [ ] Lockout cooldowns inflate DPS (Karthus Q, Bel'Veth R)
  - [ ] Hwei W buff exists only in its forms
  - [ ] Percent values not recognised as percent (Aphelios "Bonus as", "Heal amount spell", "Secondary minion penalty"; Nidalee "Passive percent ms", "Pounce cooldown" without unit)
  - [ ] Rank 0 still shows non-rank-scaled values (Annie E ally move speed 37.65 %)
  - [ ] `NumberField` with `min` but no clamp (target max HP): typing "0" is replaced by "1" mid-edit
  - [ ] Ability scalings: check and complete the scalings shown per ability (missing or wrong ratios, unknown `mStat` 13-16, bonus vs total stat basis)
- [ ] Ability rotations / combos (full damage of a combo vs the target)
- [ ] Time-to-kill vs a target dummy
- [ ] Detailed, colour-coded item descriptions (tooltip like the rune one, using the item text tags)
- [ ] Champion nicknames in search ("j4", "voli", "cass"); Data Dragon has no champion aliases, so this needs a documented constant list or another source
- [ ] Localisation (Data Dragon supports other languages)
- [ ] Deploy to GitHub Pages via GitHub Actions
