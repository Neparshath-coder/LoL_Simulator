# BADIDEAS — discussed and rejected

Every idea that was discussed and then rejected goes here, with **why** it was rejected,
so it is not proposed again without new arguments.

| Idea | Why rejected | Date |
|------|--------------|------|
| Scrape the League of Legends wiki for stats | Fragile HTML scraping, licensing questions, breaks on wiki layout changes. Data Dragon is official and machine-readable. | 2026-12-01 |
| Use the authenticated Riot API | Needs an API key and a backend to hide it; the data we need (champions, items) is public on Data Dragon anyway. | 2026-12-01 |
| Commit a copy of champion/item JSON into the repo | Goes stale every patch (~every 2 weeks). Fetching the latest version at runtime keeps the site current without code changes. | 2026-12-01 |
| Run a backend server | The project only needs public static data and client-side math; a static site is cheaper and simpler to host. | 2026-12-01 |
| Store the champion attack speed bonus as percent points (2.5) like Data Dragon | Mixing units (items use fractions, champions percent points) caused ambiguity; everything is a fraction internally and only the UI multiplies by 100. | 2026-12-01 |
| Use the first-draft negative-resist EHP formula `HP × 2 / (2 − r/100)` | It disagrees with the real game formula (damage multiplier `2 − 100/(100 − r)`); implemented the real one. | 2026-12-01 |
| Derive gold values from starter items (e.g. omnivamp from Doran's Blade) | Starter items are deliberately over-efficient; their stats would be valued too low. Use the cheapest regular component instead. | 2026-12-01 |
| Hard-code the derived gold values (e.g. 30 per lethality) | Breaks when a balance patch changes a component's price or stats; values are re-derived from the loaded data, constants are fallbacks only. | 2026-12-01 |
| Keep ability haste at a constant 26.67 gold/point | Glowing Mote (pure 5 AH component) exists, so AH is derived from data like every other stat. | 2026-12-01 |
| Silently fall back to default gold values when a reference item is not found | A renamed item would quietly freeze a stat's value at an outdated number; fallbacks are kept but shown as a warning on the Items page. | 2026-12-01 |
| Leave stat shards out because Data Dragon has no shard data | Shards are a large, fixed part of every build's stats. They are kept as documented constants in `src/engine/runes.ts` and are the one exception to "never hard-code patch data". | 2026-12-01 |
| Render rune descriptions with `dangerouslySetInnerHTML` | The HTML has custom client tags (`<lol-uikit-tooltipped-keyword>`) and is outside content. We strip the tags to plain text instead. | 2026-12-01 |
| Add a router library (react-router) | Three pages only; a ~20 line hash router avoids a dependency and works on GitHub Pages without server rewrites. | 2026-12-01 |
| Use the kill input for mark- or pickup-based stacks (Kindred marks, Cho'Gath Feast, Nasus Q, Thresh/Senna souls) | Those stacks need a specific target, ability or pickup, not just a kill or assist. Deriving them from kills would show stats the player may not have. | 2026-12-01 |
| Hard-code all rune stack values like the shards | Data Dragon rune descriptions contain the numbers (e.g. Conqueror's "1.8-4 Adaptive Force per stack"), so they are parsed and update with each patch. Constants are used only for numbers missing from the text. | 2026-12-01 |
| One "takedowns" input for all kill-based stacks | Mejai's and Dark Seal give different Glory for kills and assists. The owner chose separate kills and assists inputs. | 2026-12-01 |
| Hard-coded item id lists for role-locked items (tier 3 boots, support upgrades, jungle pets) | Ids change between patches and would break rule 2. The locks are derived from the item graph (`from` + tags), see `features/roles.md`. | 2026-12-01 |
| Show World Atlas to every role | Owner decision: the support item belongs to the Support role. It is shown with role None and picking it selects Support (same for tier 3 boots → Mid). | 2026-12-01 |
| Quest progress in points (a slider per role quest) | Data Dragon has no quest point numbers, so the points would be invented constants. Owner chose a "Quest completed" checkbox instead (2026-12-02). | 2026-12-02 |
| Scrape the wiki at runtime for item passive numbers | Same reasons as wiki scraping above. Missing Data Dragon numbers are documented constants in `src/engine/itemEffects.ts`; numbers present in the Data Dragon text are parsed. | 2026-12-01 |
| Put situational item stats (Lifeline, actives, in-combat passives) into the normal total | They are not always on and would overstate the build. They get their own Situational column with a checkbox per effect. | 2026-12-01 |
| Recommended items in the item shop (hard-coded lists per class or lane, class tabs derived from item stats, per-champion recommendations) | Riot publishes no official recommended items (Data Dragon has none). Hand lists go stale each patch (rule 2), and the stat-derived class tabs that were built first were only a guess (e.g. Sterak's and Thornmail landed in Tank), so the owner had them removed. | 2026-12-01 |
| Count item shields as bonus health in the normal EHP | Shields are temporary, often damage-type specific and scaled by heal & shield power; they are listed separately with their own EHP-with-shields metric. | 2026-12-01 |
| Take ability numbers from Data Dragon only | Data Dragon's ability damage values are empty (`effect` arrays are zeros, tooltip placeholders are never filled). Community Dragon's extracted game data has the real values and formulas, loaded per champion. | 2026-12-01 |
| Ability ranks follow the standard max order automatically | Owner decision: ranks are set by hand per ability; impossible combinations only show a warning. | 2026-12-01 |
| "DPS while active" for permanent / toggle effects (Amumu W) and passive DoTs (Brand's burn) | A permanent effect has no finite active window, and a passive DoT is not the ability's own damage window; the metric is only shown for finite windows such as Rumble Q or channels. | 2026-12-01 |
| Simplified enemies (only champion, level and items, or plain armor / MR / HP numbers) | Owner decision: an enemy gets the same details as your own build (runes, stacks, role, item passives, ability ranks and buffs), so the full build editor is reused for every enemy. | 2026-12-02 |
| Hand-correct every ability the parser cannot read, up front | Owner decision: unparsed values are shown raw and flagged first; corrections may come later (`TODO.md`). | 2026-12-01 |
| Combine percent armor/magic penetration from several items multiplicatively | Owner decision: percent penetration items are unique in the game, so a build may hold at most one percent armor pen item and one percent magic pen item (Black Cleaver, Bloodletter's Curse and Terminus included). The limit is enforced in the item shop instead, see `features/build-calculator.md`. | 2026-12-02 |
| Model fight-only runes as stats (Bone Plating, Coup de Grace, Cut Down, Last Stand, keystone damage, Nimbus Cloak / Approach Velocity move speed) | They reduce or amplify damage, or give move speed for a few seconds after a specific action; they are not stats "on paper". They belong to a future fight simulation, not to the stat table. | 2026-12-02 |
| Count Jack of All Trades stacks from the game's exact stat list | Data Dragon item stat keys do not match the game's stat list one to one (flat/percent pairs, gold per 10). The count uses distinct non-zero item stats (without gold) and is marked approximate. | 2026-12-02 |
