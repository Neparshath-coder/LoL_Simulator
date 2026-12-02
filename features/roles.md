# Feature: Role (role quest rewards)

> Status: implemented

## Purpose

Since season 2026 every role has a **role quest**. Completing it unlocks a reward. The
build calculator has a **Role** option and, once a role is picked, a **Quest completed**
checkbox (on by default). With the box on, the role's reward is unlocked. With it off, the
champion plays the role but has not finished the quest yet. Without a role (`None`) no
reward is unlocked and role-locked items are hidden from the item picker.

## Quest progress

Data Dragon has no quest point numbers (the quest item texts are point-based without
numbers), so progress is only **completed / not completed** (`BuildSetup.roleQuestCompleted`,
default `true`). With the quest **not completed**:

| Role    | What is missing |
|---------|-----------------|
| Top     | Level cap stays **18**; the current level is clamped |
| Jungle  | No move speed bonus. Jungle pets stay allowed (you start with them) |
| Mid     | No bonus AD / AP %, no tier 3 boots |
| Bot     | No 7th boots slot (slots are rearranged like leaving Bot) |
| Support | World Atlas is allowed; the Bounty of Worlds upgrades are not |

- **Reward items** (`isQuestRewardItem(item)`): Mid-locked items (tier 3 boots) and
  Support-locked items that are not role triggers (the Bounty of Worlds upgrades). World
  Atlas and jungle pets are not rewards. Derived from `roleLock` / `roleTrigger`, no id list.
- The item picker still lists reward items but blocks them with "Requires the {Role} quest to
  be completed" (`questBlockReason`).
- Unticking the box clamps the level and clears reward items like a role change
  (`setRoleQuestCompleted` in `buildSetup.ts`). Ticking it again does not bring the items back.
- Changing the role resets the box to completed. Picking a role-trigger item (tier 3 boots,
  World Atlas) with role None switches the role with the quest completed.
- Enemy setups in matchups have the same checkbox (shared build editor).

## Rewards (patch 16.23)

| Role    | Reward modelled in the calculator                                    | Source of the numbers |
|---------|----------------------------------------------------------------------|-----------------------|
| None    | Nothing. Level 1–18. Role-locked items hidden, except the role-trigger items (World Atlas, tier 3 boots), which switch the role when picked. | –                     |
| Top     | Level cap raised to **20** (18 while the quest is not completed). Levels 19–20 use the normal growth formula. | constant `TOP_QUEST_MAX_LEVEL` (Data Dragon only says "increased level cap") |
| Jungle  | Unlocks jungle pets. Optional toggle "In jungle / river": +4 % move speed, +8 % when "Out of combat" is also set in Stacks. | constants (Data Dragon has no numbers) |
| Mid     | Unlocks tier 3 boots. **+X % bonus AD and +X % AP** (X = 8 on 16.23). | parsed from Data Dragon item "Mid Lane Quest Reward" text |
| Bot     | Boots move to an extra 7th slot (6 items + boots).                    | –                     |
| Support | Unlocks World Atlas and the Bounty of Worlds upgrades (Celestial Opposition, Dream Maker, …). | – |

Not modelled (no stat effect): bonus gold / XP, Teleport and Smite upgrades, control ward
slot and discount. Each role shows its reward lines (plain text from Data Dragon) under the
selector, so these are still visible.

## Role-locked items

Detected from the item graph, never from a hard-coded id list (`src/data/normalize.ts`):

- **Mid** – tier 3 boots: an item built `from` a tier 2 boots item (an item tagged `Boots`
  that itself has a non-empty `from`). E.g. Swiftmarch, Gunmetal Greaves, Immortal Path.
- **Support** – the support item and its upgrades: a buyable item tagged both `GoldPer`
  and `Lane` with an empty `from` (World Atlas), and any item built `from` an item tagged
  both `GoldPer` and `Lane` (the Bounty of Worlds upgrades).
- **Jungle** – jungle pets: items tagged `Jungle` but not `Lane` (potions and trinkets are
  tagged both). Only Smite users (junglers) can buy them in game.

`Item.roleLock` holds the role (or is absent). `Item.roleTrigger` is `true` for **tier 3
boots** (Mid) and **World Atlas** (Support): these are also shown while the role is **None**,
and picking one with role None switches the role to its `roleLock` (like completing that
quest). Bounty of Worlds upgrades and jungle pets are not triggers: they need the role first.
With any other role (e.g. Top) trigger items of another role stay hidden. Because only one
role can be active, picking e.g. tier 3 boots while World Atlas is in a slot switches to Mid
and clears World Atlas (normal role-change rules).

 The Items page shows a small role badge;
the build calculator's picker hides items whose `roleLock` differs from the chosen role.
Changing the role (pure helper `rearrangeSlotsForRole` in `src/engine/roles.ts`) clears slots
with items the new role cannot use and clamps the level to the new cap. Entering Bot moves
the first boots from the 6 main slots into the boots slot (if that slot is empty) and clears
any other boots from the main slots; while Bot is picked, the main slots cannot hold boots.
Leaving Bot removes the boots slot.

## Formulas

- Level cap: `maxLevelForRole(role, questCompleted = true)` = 20 for Top with the quest completed, else 18. `levelFactor` accepts levels up to 20
  (the official formula is valid for any level). Rune shards, rune text and stacks that
  scale "from level 1 to 18" keep their level-18 value at 19–20 (approximation; the shard text then says
  "level 18 value, capped").
- Mid: `roleAD = X × bonusAD` where bonusAD = items + runes + stacks AD;
  `roleAP = X × totalAP` (champions have no base AP). Applied after all other sources.
  If the percentage cannot be parsed, the bonus is 0 and the UI shows a warning.
- Jungle: `moveSpeedPercent += 0.04` (or `0.08` when out of combat) while the toggle is on.

The role's stats are shown in a **From role** column (only when non-zero).

## Code

- `src/engine/roles.ts` — `Role`, `ROLES`, `maxLevelForRole`, `canUseItem`, `canPickItem`, `roleAfterPick`, `roleStats`, `rearrangeSlotsForRole` (all take an optional `questCompleted`, default `true`), `isQuestRewardItem`, `questBlockReason`, `hasBotBootsSlot`,
  constants `TOP_QUEST_MAX_LEVEL`, `JUNGLE_MS_PERCENT`, `JUNGLE_MS_PERCENT_OUT_OF_COMBAT`,
  `parseMidBonusPercent` (description text → fraction).
- `src/data/normalize.ts` — `roleLockFor(id, raw, all)`, `normalizeRoleQuests(items)` →
  `RoleQuestData` (`midBonusPercent`, reward lines per role; whitespace collapsed. Some lines
  read oddly, e.g. "+300immediately", because Data Dragon itself drops the gold icon/number text).
- `src/components/RolePicker.tsx` — role selector + reward lines + jungle toggle. The
  selector is a row of icon buttons side by side (a `radiogroup`, one `radio` button per
  role, label in `title`/`aria-label`). Data Dragon has no role icons, so the Top / Jungle /
  Mid / Bot / Support icons are Community Dragon's position icons
  (`raw.communitydragon.org/latest/.../position-selector/positions/icon-position-{top,jungle,middle,bottom,utility}.png`);
  None is an inline "circle with slash" SVG. The URL mapping is `roleIconUrl(role)` in
  `src/data/api.ts`.
