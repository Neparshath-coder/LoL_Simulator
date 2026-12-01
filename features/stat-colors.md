# Feature: Stat colours

> Status: implemented

## Purpose

League of Legends shows each stat in its own colour (AD orange, AP purple, health green,
armor yellow, …). The site uses the same colour convention everywhere a stat appears, so
players recognise the stats at a glance.

## Colour kinds

One list of colour **kinds**, each a CSS class `stat-<kind>` backed by a colour token on
`:root` (with a lighter or darker variant for the light theme, so the text stays readable).
The colours follow the League wiki's stat colour convention. They are styling, not patch
data.

| Kind | Used for | Dark-theme colour |
|---|---|---|
| `ad` | attack damage, physical damage, lethality, armor penetration | `#ff8c34` (orange) |
| `ap` | ability power, magic damage, magic penetration | `#a48cff` (purple) |
| `health` | health, health regen | `#3fc77a` (green) |
| `mana` | mana, mana regen | `#3fa9f5` (blue) |
| `armor` | armor | `#f5c542` (yellow) |
| `mr` | magic resist | `#7ab8ff` (light blue) |
| `as` | attack speed | `#f3d36b` (pale yellow) |
| `crit` | crit chance, crit damage | `#ff5f5f` (red) |
| `ms` | move speed | `#e8e0c8` (cream) |
| `haste` | ability haste | `#e6e6e6` (white) |
| `heal` | life steal, omnivamp, healing, heal & shield power | `#56d6a0` (teal-green) |
| `shield` | shields | `#cfd8dc` (silver) |
| `true` | true damage | `#ffffff` (white, bold) |
| `adaptive` | adaptive force / damage (`#48C4B7` in Riot's text) | `#48c4b7` (teal) |
| `status` | crowd control, tenacity, slow resist | `#c79cff` (lilac) |
| `gold` | gold, gold per 10 | `#f0c050` (gold) |

## Where the colours are used

1. **Stat table and stat lists:** in the build calculator, champion and item pages, each
   stat's label is coloured by its kind. `STAT_COLOR: Record<StatKey, StatColorKind | null>`
   lives in `src/components/statMeta.ts`. `attackRange` has no colour;
   `baseHpRegenPercent` / `baseManaRegenPercent` use `health` / `mana`. Numbers keep the normal text
   colour, so the table stays easy to read.
2. **Rune tooltips** (`features/runes.md`): every line is split into segments.
   - **Tagged text:** Riot's tags give the kind: `scaleAD`, `physicalDamage` → `ad`;
     `scaleAP`, `magicDamage` → `ap`; `scaleHealth`, `health` → `health`; `scaleMana` →
     `mana`; `scaleArmor` → `armor`; `scaleMR` → `mr`; `attackSpeed` → `as`; `scaleCrit` →
     `crit`; `speed`, `MS` → `ms`; `lifeSteal`, `omnivamp`, `healing` → `heal`; `shield` →
     `shield`; `trueDamage` → `true`; `status` → `status`; `gold` → `gold`; `scaleLethality`,
     `armorPen` → `ad`; `<font color='#48C4B7'>` → `adaptive`. Other tags have no kind.
   - **Untagged text:** ratio terms the resolver finds in plain text (e.g. "+0.1 bonus AD"
     in Electrocute) get the kind of their stat.
   - Each note is coloured by the kind of the stat it uses.
3. **Item descriptions:** items keep their current display. Colouring the item text is in
   `TODO.md`.

## Engine

- The tag → kind map and the segment splitting are pure, in `src/engine/runeText.ts`.
  `RuneTextLine` gets `segments: { text: string; kind: StatColorKind | null }[]`, and
  `text` stays the joined plain text. Each note becomes `{ text, kind }`.
- `StatColorKind` is a string union exported from `src/engine/runeText.ts`.
- Nested tags: the innermost known kind wins.
- Plain text only, never `dangerouslySetInnerHTML`. Kinds become CSS class names from a
  fixed list, never from the input text.
