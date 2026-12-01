# TODO — ideas not yet implemented

Ideas move out of this file when they are implemented (documented in `features/`) or
rejected (moved to `BADIDEAS.md` with the reason).

## Later

- [ ] Role quest progress (quest not yet completed) instead of "role = reward unlocked"
- [ ] Include the role in shareable build URLs
- [ ] Exact Health Scaling shard / level-scaled rune values at levels 19–20 (currently the level-18 value)

- [ ] Combine armor/magic penetration multiplicatively across items (currently summed)
- [ ] Item uniqueness rules and boots limit in the build calculator
- [ ] Component tests for the UI (only the engine and data layers have tests)

- [ ] Compare two builds side by side
- [ ] Compare two champions at the same level ("who has more armor at level 9?")
- [ ] Rankings: "highest base AD at level 18", "tankiest level 1" across all champions
- [ ] Stat-per-level charts (line chart of a stat from level 1 to 18)
- [ ] Shareable build URLs (encode champion/level/items in the query string)
- [ ] Patch selector (load an older Data Dragon version) and patch-to-patch diff
- [ ] Use the real attack speed ratio per champion (from Community Dragon) instead of base AS
- [ ] Item passives with simple numeric effects (e.g. Infinity Edge crit damage, Rabadon's AP amp, Warmog's bonus HP)
- [ ] Numeric effects of simple stat runes (e.g. Absolute Focus AP, Conditioning resists)
- [ ] Deaths input for stacks (Glory lost on death, Hubris buff removed)
- [ ] More stacking champion passives: Sion Soul Furnace (verify values), Veigar spell-hit stacks, Bel'Veth monster stacks; exact Rengar/Bel'Veth scaling tables
- [ ] Include kills/assists and rune stacks in shareable build URLs
- [ ] Read stat shard values from Community Dragon `perks.json` instead of constants (needs description parsing)
- [ ] Include the rune page in shareable build URLs
- [ ] Enemy target: damage after armor/MR including lethality/penetration
- [ ] Ability damage at a given rank with ratios (needs ability data, Data Dragon is incomplete)
- [ ] Time-to-kill vs a target dummy
- [ ] Detailed, colour-coded item descriptions (tooltip like the rune one, using the item text tags)
- [ ] Localisation (Data Dragon supports other languages)
- [ ] Deploy to GitHub Pages via GitHub Actions
