# TODO — ideas not yet implemented

Ideas move out of this file when they are implemented (documented in `features/`) or
rejected (moved to `BADIDEAS.md` with the reason).

## Later

- [ ] Role quest progress (quest not yet completed) instead of "role = reward unlocked"
- [ ] Include the role in shareable build URLs
- [ ] Lane positions (Top/Jungle/…) in the champion picker; Data Dragon only has classes (Fighter, Mage, …), so this needs another source
- [ ] Exact Health Scaling shard / level-scaled rune values at levels 19–20 (currently the level-18 value)

- [ ] Combine armor/magic penetration multiplicatively across items (currently summed)
- [ ] Item uniqueness rules and boots limit in the build calculator (e.g. Manamune + Muramana currently both apply Awe; in game unique passives don't stack)
- [ ] Better item selection in the build calculator: copy / paste items (single slots or a whole build) between slots and between your setup and the enemy setups
- [ ] Focus trap in the modals (item shop, champion picker): Tab can currently leave the dialog
- [ ] Fuzzy search in the champion picker and item shop (typos and abbreviations, e.g. "mlphite", "bork", "ie"); search currently matches plain substrings
- [ ] Component tests for the UI (only the engine and data layers have tests)

- [ ] Compare two builds side by side
- [ ] Compare two champions at the same level ("who has more armor at level 9?")
- [ ] Rankings: "highest base AD at level 18", "tankiest level 1" across all champions
- [ ] Stat-per-level charts (line chart of a stat from level 1 to 18)
- [ ] Shareable build URLs (encode champion/level/items in the query string)
- [ ] Patch selector (load an older Data Dragon version) and patch-to-patch diff
- [ ] Item passives not yet modelled: heals (Protoplasm Harness, Death's Dance), damage reduction (Plated Steelcaps, Randuin's), enemy debuffs (Black Cleaver, Abyssal Mask), Rod of Ages level-up, Spirit Visage health regen
- [ ] On-hit effect damage from items (Muramana Shock, Blade of the Ruined King, Nashor's Tooth, Wit's End, Recurve Bow, Kraken Slayer, Spellblade items, …) and champion on-hit passives, added to auto-attack DPS and to the matchup damage after resistances
- [ ] Show permanent item passive stats (hastes, regen) on the Items page and value them for gold efficiency
- [ ] Exact per-level tables for level-scaled item shields (currently linear 1–18, approx.)
- [ ] Revitalize's extra 10 % heal/shield below 40 % health for Lifeline shields
- [ ] Include item passive sliders and situational toggles in shareable build URLs
- [ ] Numeric effects of simple stat runes (e.g. Absolute Focus AP, Conditioning resists)
- [ ] Deaths input for stacks (Glory lost on death, Hubris buff removed)
- [ ] More stacking champion passives: Sion Soul Furnace (verify values), Veigar spell-hit stacks, Bel'Veth monster stacks; exact Rengar/Bel'Veth scaling tables
- [ ] Include kills/assists and rune stacks in shareable build URLs
- [ ] Read stat shard values from Community Dragon `perks.json` instead of constants (needs description parsing)
- [ ] Include the rune page in shareable build URLs
- [ ] Effective HP against an enemy's damage mix (weight physical / magic / true by their AA + ability DPS split)
- [ ] Include enemy setups in shareable build URLs
- [ ] "Copy my build" button for an enemy setup (start an enemy from your current build)
- [ ] Enemy damage-reduction passives in matchups (Plated Steelcaps vs autos, Randuin's crit reduction)
- [ ] Armor / magic resist reduction (Black Cleaver, Abyssal Mask) applied to the enemy in matchups
- [ ] Hand-written corrections for abilities the generic Community Dragon parser shows as "unparsed" (e.g. `src/engine/abilityOverrides.ts`, documented with wiki source)
- [ ] Include ability ranks, target inputs and ability buff toggles in shareable build URLs
- [ ] Real form names from a Community Dragon locale file (form labels are guessed from tooltips / spell names)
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
- [ ] Use the item shop layout (stat filters) on the Items page too
- [ ] Detailed, colour-coded item descriptions (tooltip like the rune one, using the item text tags)
- [ ] Localisation (Data Dragon supports other languages)
- [ ] Deploy to GitHub Pages via GitHub Actions
