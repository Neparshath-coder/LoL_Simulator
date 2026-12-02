import { describe, expect, it } from 'vitest';
import { calculateBuild } from './build';
import { changeRole, emptyBuildSetup, pickSetupItem, setRoleQuestCompleted, setupItems, calculateSetup, MAIN_SLOTS } from './buildSetup';
import { makeItem, testChampion } from './fixtures';
import {
  JUNGLE_MS_PERCENT, TOP_QUEST_MAX_LEVEL, canPickItem, canUseItem, hasBotBootsSlot, isQuestRewardItem, maxLevelForRole, questBlockReason,
  rearrangeSlotsForRole, roleStats,
} from './roles';

const boots3 = makeItem('Tier3 Boots', 1100, { moveSpeed: 45 }, { roleLock: 'mid', roleTrigger: true, tags: ['Boots'], id: 'b3' });
const boots1 = makeItem('Boots', 300, { moveSpeed: 25 }, { tags: ['Boots'], id: 'b1' });
const atlas = makeItem('World Atlas', 400, {}, { roleLock: 'support', roleTrigger: true, id: 'atlas' });
const supportUpgrade = makeItem('Support Upgrade', 2200, {}, { roleLock: 'support', id: 'up', from: ['bounty'] });
const pet = makeItem('Jungle Pet', 450, {}, { roleLock: 'jungle', id: 'pet' });
const sword = makeItem('Sword', 1000, { attackDamage: 100 }, { id: 'sword' });

describe('quest reward items', () => {
  it('are tier 3 boots and the support upgrades, not World Atlas or jungle pets', () => {
    expect(isQuestRewardItem(boots3)).toBe(true);
    expect(isQuestRewardItem(supportUpgrade)).toBe(true);
    expect(isQuestRewardItem(atlas)).toBe(false);
    expect(isQuestRewardItem(pet)).toBe(false);
    expect(isQuestRewardItem(sword)).toBe(false);
  });
  it('canUseItem / canPickItem: defaults unchanged, blocked without the quest', () => {
    expect(canUseItem(boots3, 'mid')).toBe(true);
    expect(canUseItem(boots3, 'mid', false)).toBe(false);
    expect(canUseItem(boots1, 'mid', false)).toBe(true);
    expect(canUseItem(atlas, 'support', false)).toBe(true);
    expect(canUseItem(supportUpgrade, 'support')).toBe(true);
    expect(canUseItem(supportUpgrade, 'support', false)).toBe(false);
    expect(canUseItem(pet, 'jungle', false)).toBe(true);
    expect(canPickItem(boots3, 'none')).toBe(true);
    expect(canPickItem(boots3, 'none', false)).toBe(true);
  });
  it('questBlockReason names the role', () => {
    expect(questBlockReason(boots3, 'mid', false)).toBe('Requires the Mid quest to be completed');
    expect(questBlockReason(supportUpgrade, 'support', false)).toBe('Requires the Support quest to be completed');
    expect(questBlockReason(boots3, 'mid', true)).toBeNull();
    expect(questBlockReason(atlas, 'support', false)).toBeNull();
    expect(questBlockReason(sword, 'mid', false)).toBeNull();
    expect(questBlockReason(boots3, 'none', false)).toBeNull();
  });
});

describe('role effects without the quest', () => {
  it('Top: level cap 18 instead of 20', () => {
    expect(maxLevelForRole('top')).toBe(TOP_QUEST_MAX_LEVEL);
    expect(maxLevelForRole('top', false)).toBe(18);
    const r = calculateBuild(testChampion, 20, [], undefined, undefined, { role: 'top', midBonusPercent: null, inJungle: false, questCompleted: false });
    expect(r.level).toBe(18);
    const full = calculateBuild(testChampion, 20, [], undefined, undefined, { role: 'top', midBonusPercent: null, inJungle: false });
    expect(full.level).toBe(20);
  });
  it('Mid: no bonus AD/AP', () => {
    const input = { bonusAd: 100, totalAp: 200, inJungle: false, outOfCombat: false };
    expect(roleStats('mid', 0.08, input).attackDamage).toBeCloseTo(8);
    expect(roleStats('mid', 0.08, input, false).attackDamage).toBe(0);
    expect(roleStats('mid', 0.08, input, false).abilityPower).toBe(0);
    const arg = { role: 'mid' as const, midBonusPercent: 0.08, inJungle: false };
    const on = calculateBuild(testChampion, 1, [sword], undefined, undefined, arg);
    const off = calculateBuild(testChampion, 1, [sword], undefined, undefined, { ...arg, questCompleted: false });
    expect(on.role.attackDamage).toBeCloseTo(8);
    expect(off.role.attackDamage).toBe(0);
  });
  it('Jungle: no move speed bonus', () => {
    const input = { bonusAd: 0, totalAp: 0, inJungle: true, outOfCombat: false };
    expect(roleStats('jungle', null, input).moveSpeedPercent).toBeCloseTo(JUNGLE_MS_PERCENT);
    expect(roleStats('jungle', null, input, false).moveSpeedPercent).toBe(0);
  });
  it('Bot: no 7th boots slot, rearranged like leaving Bot', () => {
    expect(hasBotBootsSlot('bot')).toBe(true);
    expect(hasBotBootsSlot('bot', false)).toBe(false);
    expect(hasBotBootsSlot('top', true)).toBe(false);
    const slots = [sword, null, null, null, null, null, boots1];
    const kept = rearrangeSlotsForRole(slots, 'bot', 'bot', 6);
    expect(kept[6]).toBe(boots1);
    const off = rearrangeSlotsForRole(slots, 'bot', 'bot', 6, false);
    expect(off[6]).toBeNull();
    expect(off[0]).toBe(sword);
  });
});

describe('setup state', () => {
  const withRole = (role: Parameters<typeof changeRole>[1]) => changeRole(emptyBuildSetup('you', 20), role);

  it('defaults to completed and a role change resets it', () => {
    expect(emptyBuildSetup().roleQuestCompleted).toBe(true);
    const s = setRoleQuestCompleted(withRole('top'), false);
    expect(changeRole(s, 'mid').roleQuestCompleted).toBe(true);
  });
  it('Top: unticking clamps the level', () => {
    const top = withRole('top');
    expect(top.level).toBe(20);
    const off = setRoleQuestCompleted(top, false);
    expect(off.level).toBe(18);
    expect(setRoleQuestCompleted(off, true).level).toBe(18);
  });
  it('Mid: unticking removes tier 3 boots, picking them is blocked, and no bonus applies', () => {
    let s = withRole('mid');
    s = pickSetupItem(s, 0, boots3);
    s = pickSetupItem(s, 1, sword);
    expect(s.slots[0]).toBe(boots3);
    const off = setRoleQuestCompleted(s, false);
    expect(off.slots[0]).toBeNull();
    expect(off.slots[1]).toBe(sword);
    expect(pickSetupItem(off, 2, boots3).slots[2]).toBeNull();
    const bonus = (setup: typeof s) => calculateSetup(setup, testChampion, [], 0.08).role.attackDamage;
    expect(bonus(s)).toBeGreaterThan(0);
    expect(bonus(off)).toBe(0);
  });
  it('Bot: unticking clears the boots slot and ignores it in the build', () => {
    let s = withRole('bot');
    s = { ...s, slots: s.slots.map((x, i) => (i === MAIN_SLOTS ? boots1 : i === 0 ? sword : x)) };
    expect(setupItems(s)).toContain(boots1);
    const off = setRoleQuestCompleted(s, false);
    expect(off.slots[MAIN_SLOTS]).toBeNull();
    expect(setupItems(off)).not.toContain(boots1);
    expect(setupItems(off)).toContain(sword);
  });
  it('Jungle: no move speed, pets stay', () => {
    let s = { ...withRole('jungle'), inJungle: true };
    s = pickSetupItem(s, 0, pet);
    const off = setRoleQuestCompleted(s, false);
    expect(off.slots[0]).toBe(pet);
    expect(calculateSetup(s, testChampion, [], null).role.moveSpeedPercent).toBeGreaterThan(0);
    expect(calculateSetup(off, testChampion, [], null).role.moveSpeedPercent).toBe(0);
  });
  it('Support: World Atlas stays, upgrades are removed and blocked', () => {
    let s = withRole('support');
    s = pickSetupItem(s, 0, atlas);
    const both = { ...s, slots: s.slots.map((x, i) => (i === 1 ? supportUpgrade : x)) };
    const off = setRoleQuestCompleted(both, false);
    expect(off.slots[0]).toBe(atlas);
    expect(off.slots[1]).toBeNull();
    expect(pickSetupItem({ ...off, slots: off.slots.map((x, i) => (i === 0 ? null : x)) }, 2, supportUpgrade).slots[2]).toBeNull();
  });
  it('picking a reward item from role None switches the role with the quest completed', () => {
    const s = { ...emptyBuildSetup(), roleQuestCompleted: false };
    const r = pickSetupItem(s, 0, boots3);
    expect(r.role).toBe('mid');
    expect(r.roleQuestCompleted).toBe(true);
    expect(r.slots[0]).toBe(boots3);
  });
  it('unchanged setup when ticking to the same value', () => {
    const s = withRole('top');
    expect(setRoleQuestCompleted(s, true)).toBe(s);
  });
});
