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
| Add a router library (react-router) | Three pages only; a ~20 line hash router avoids a dependency and works on GitHub Pages without server rewrites. | 2026-12-01 |
