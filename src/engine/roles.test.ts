import { describe, expect, it } from 'vitest';
import { calculateBuild } from './build';
import { MAX_LEVEL, clampLevel, levelFactor } from './champion';
import { makeItem, testChampion } from './fixtures';
import {
  JUNGLE_MS_PERCENT, JUNGLE_MS_PERCENT_OUT_OF_COMBAT, canPickItem, canUseItem, maxLevelForRole, parseMidBonusPercent, pickItem, rearrangeSlotsForRole, roleAfterPick,
} from './roles';
import { emptyRunePage } from './runes';
import { emptyStackInputs } from './stacks';

describe('levels 19 and 20', () => {
  it('continues the growth formula', () => {
    expect(levelFactor(18)).toBeCloseTo(17 * (0.7025 + 0.0175 * 17));
    expect(levelFactor(19)).toBeCloseTo(18.315, 3);
    expect(levelFactor(20)).toBeCloseTo(19.665, 3);
    expect(levelFactor(25)).toBeCloseTo(19.665, 3);
  });
  it('clampLevel takes a max', () => {
    expect(clampLevel(20)).toBe(MAX_LEVEL);
    expect(clampLevel(20, 20)).toBe(20);
    expect(clampLevel(0, 20)).toBe(1);
  });
});

describe('role helpers', () => {
  it('maxLevelForRole', () => {
    expect(maxLevelForRole('top')).toBe(20);
    expect(maxLevelForRole('none')).toBe(18);
    expect(maxLevelForRole('mid')).toBe(18);
  });
  it('canUseItem', () => {
    expect(canUseItem(makeItem('A', 1, {}), 'none')).toBe(true);
    expect(canUseItem(makeItem('B', 1, {}, { roleLock: 'mid' }), 'none')).toBe(false);
    expect(canUseItem(makeItem('B', 1, {}, { roleLock: 'mid' }), 'mid')).toBe(true);
  });
  it('parseMidBonusPercent', () => {
    expect(parseMidBonusPercent('+8% bonus Attack Damage and Ability Power')).toBeCloseTo(0.08);
    expect(parseMidBonusPercent('8% bonus Attack Damage and Ability Power')).toBeCloseTo(0.08);
    expect(parseMidBonusPercent('+7.5% bonus attack damage and ability power')).toBeCloseTo(0.075);
    expect(parseMidBonusPercent('nothing')).toBeNull();
  });
});

describe('calculateBuild with roles', () => {
  const none = { role: 'none' as const, midBonusPercent: null, inJungle: false };
  it('top reaches level 20, none clamps to 18', () => {
    const r20 = calculateBuild(testChampion, 20, [], undefined, undefined, { ...none, role: 'top' });
    expect(r20.level).toBe(20);
    expect(r20.base.hp).toBeCloseTo(600 + 100 * 19.665);
    expect(calculateBuild(testChampion, 20, []).level).toBe(18);
    expect(calculateBuild(testChampion, 20, [], undefined, undefined, none).level).toBe(18);
  });
  it('without role the role block is zero', () => {
    const r = calculateBuild(testChampion, 10, []);
    expect(r.role.attackDamage).toBe(0);
    expect(r.role.moveSpeedPercent).toBe(0);
  });
  it('mid adds % of bonus AD and total AP', () => {
    const items = [makeItem('X', 1000, { attackDamage: 100, abilityPower: 200 })];
    const r = calculateBuild(testChampion, 1, items, undefined, undefined, { role: 'mid', midBonusPercent: 0.08, inJungle: false });
    expect(r.role.attackDamage).toBeCloseTo(8);
    expect(r.role.abilityPower).toBeCloseTo(16);
    expect(r.total.attackDamage).toBeCloseTo(60 + 100 + 8);
    expect(r.total.abilityPower).toBeCloseTo(216);
  });
  it('mid with unknown percent adds nothing', () => {
    const items = [makeItem('X', 1000, { attackDamage: 100 })];
    const r = calculateBuild(testChampion, 1, items, undefined, undefined, { role: 'mid', midBonusPercent: null, inJungle: false });
    expect(r.role.attackDamage).toBe(0);
  });
  it('jungle move speed in / out of combat', () => {
    const jg = { role: 'jungle' as const, midBonusPercent: null, inJungle: true };
    const inCombat = calculateBuild(testChampion, 1, [], emptyRunePage(), { inputs: emptyStackInputs(), runeTrees: [] }, jg);
    expect(inCombat.total.moveSpeed).toBeCloseTo(340 * (1 + JUNGLE_MS_PERCENT));
    const ooc = calculateBuild(testChampion, 1, [], emptyRunePage(), { inputs: { ...emptyStackInputs(), outOfCombat: true }, runeTrees: [] }, jg);
    expect(ooc.total.moveSpeed).toBeCloseTo(340 * (1 + JUNGLE_MS_PERCENT_OUT_OF_COMBAT));
    const off = calculateBuild(testChampion, 1, [], undefined, undefined, { ...jg, inJungle: false });
    expect(off.total.moveSpeed).toBe(340);
  });
  it('runes and stacks keep their level 18 values at level 20', () => {
    const page = { ...emptyRunePage(), shardIds: ['healthScaling', 'health', null] as (string | null)[] };
    const stacks = { inputs: emptyStackInputs(), runeTrees: [] };
    const top = { ...none, role: 'top' as const };
    const r18 = calculateBuild(testChampion, 18, [], page, stacks, top);
    const r20 = calculateBuild(testChampion, 20, [], page, stacks, top);
    expect(r20.runes.hp).toBeCloseTo(r18.runes.hp);
    expect(r20.stacks.hp).toBeCloseTo(r18.stacks.hp);
  });
});

describe('rearrangeSlotsForRole', () => {
  const boots = (n: string) => makeItem(n, 300, {}, { tags: ['Boots'] });
  const sword = makeItem('Sword', 300, {});
  const pet = makeItem('Pet', 0, {}, { roleLock: 'jungle' });
  const empty = Array(7).fill(null);
  it('moves the first boots to the boots slot and clears other boots when switching to bot', () => {
    const b1 = boots('B1');
    const b2 = boots('B2');
    const r = rearrangeSlotsForRole([sword, b1, null, b2, null, null, null], 'none', 'bot');
    expect(r[6]).toBe(b1);
    expect(r.slice(0, 6)).toEqual([sword, null, null, null, null, null]);
  });
  it('keeps an existing boots slot item and clears main boots', () => {
    const b1 = boots('B1');
    const b2 = boots('B2');
    const r = rearrangeSlotsForRole([b1, null, null, null, null, null, b2], 'none', 'bot');
    expect(r[6]).toBe(b2);
    expect(r[0]).toBeNull();
  });
  it('clears unusable items and the boots slot when leaving bot', () => {
    const r = rearrangeSlotsForRole([pet, sword, null, null, null, null, boots('B')], 'bot', 'none');
    expect(r).toEqual([null, sword, null, null, null, null, null]);
    expect(rearrangeSlotsForRole(empty, 'none', 'bot')).toEqual(empty);
  });
});

describe('canPickItem / roleAfterPick / pickItem', () => {
  const t3 = makeItem('T3', 1000, {}, { tags: ['Boots'], roleLock: 'mid', roleTrigger: true });
  const atlas = makeItem('Atlas', 400, {}, { roleLock: 'support', roleTrigger: true });
  const upgrade = makeItem('Upgrade', 1000, {}, { roleLock: 'support' });
  const pet = makeItem('Pet', 0, {}, { roleLock: 'jungle' });
  const sword = makeItem('Sword', 300, {});
  const none7 = Array(7).fill(null);
  it('none can pick triggers but not upgrades or pets', () => {
    expect(canPickItem(t3, 'none')).toBe(true);
    expect(canPickItem(atlas, 'none')).toBe(true);
    expect(canPickItem(upgrade, 'none')).toBe(false);
    expect(canPickItem(pet, 'none')).toBe(false);
    expect(canPickItem(sword, 'none')).toBe(true);
  });
  it('other roles only pick their own locked items', () => {
    expect(canPickItem(atlas, 'top')).toBe(false);
    expect(canPickItem(t3, 'top')).toBe(false);
    expect(canPickItem(atlas, 'support')).toBe(true);
    expect(canPickItem(upgrade, 'support')).toBe(true);
    expect(canPickItem(t3, 'mid')).toBe(true);
    expect(canUseItem(atlas, 'none')).toBe(false);
  });
  it('roleAfterPick switches only from none', () => {
    expect(roleAfterPick(t3, 'none')).toBe('mid');
    expect(roleAfterPick(atlas, 'none')).toBe('support');
    expect(roleAfterPick(sword, 'none')).toBe('none');
    expect(roleAfterPick(upgrade, 'none')).toBe('none');
    expect(roleAfterPick(atlas, 'support')).toBe('support');
  });
  it('pickItem keeps the picked item and switches the role', () => {
    const r = pickItem([sword, ...none7.slice(1)], 1, t3, 'none');
    expect(r.role).toBe('mid');
    expect(r.slots[0]).toBe(sword);
    expect(r.slots[1]).toBe(t3);
  });
  it('picking a trigger of another role clears the old trigger', () => {
    const r = pickItem([atlas, ...none7.slice(1)], 1, t3, 'none');
    expect(r.role).toBe('mid');
    expect(r.slots[0]).toBeNull();
    expect(r.slots[1]).toBe(t3);
  });
  it('pickItem with a normal item keeps the role', () => {
    const r = pickItem(none7, 0, sword, 'top');
    expect(r.role).toBe('top');
    expect(r.slots[0]).toBe(sword);
  });
});
