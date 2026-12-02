import { describe, expect, it } from 'vitest';
import type { Champion } from '../types';
import { rumbleFixture } from './abilityFixtures';
import { buildChampionAbilities } from './abilityParser';
import { buffKey } from './abilityView';
import {
  calculateSetup, setupBuffContribution, withAbilityBuffs,
  addEnemy, changeRole, clearSetupSlot, CUSTOM_TARGET, ELIXIR_SLOT, emptyBuildSetup, MAX_ENEMIES, nextEnemyId, pickSetupChampion, pickSetupItem,
  removeEnemy, resolveTarget, setupItems, toggleSetupBuff, YOU_ID,
} from './buildSetup';
import { makeItem } from './fixtures';
import { emptyStats } from './stats';

describe('emptyBuildSetup', () => {
  it('starts empty at level 11 with no role', () => {
    const s = emptyBuildSetup('enemy-1');
    expect(s).toMatchObject({ id: 'enemy-1', champId: null, level: 11, role: 'none', targetSource: CUSTOM_TARGET });
    expect(s.slots).toHaveLength(7);
    expect(s.slots.every((x) => x === null)).toBe(true);
  });
});

describe('items and role', () => {
  const sword = makeItem('Sword', 1000, { attackDamage: 40 });
  const boots = makeItem('Boots', 300, { moveSpeed: 25 }, { tags: ['Boots'] });
  const elixir = makeItem('Elixir', 500, {});
  it('setupItems hides the boots slot unless Bot, and adds the elixir', () => {
    let s = pickSetupItem(emptyBuildSetup(), 0, sword);
    s = { ...s, slots: s.slots.map((x, i) => (i === 6 ? boots : x)), elixir };
    expect(setupItems(s).map((i) => i.name)).toEqual(['Sword', 'Elixir']);
    expect(setupItems({ ...s, role: 'bot' }).map((i) => i.name)).toEqual(['Sword', 'Boots', 'Elixir']);
  });
  it('picking into the elixir slot and clearing', () => {
    const s = pickSetupItem(emptyBuildSetup(), ELIXIR_SLOT, elixir);
    expect(s.elixir).toBe(elixir);
    expect(clearSetupSlot(s, ELIXIR_SLOT).elixir).toBeNull();
    expect(clearSetupSlot(pickSetupItem(s, 2, sword), 2).slots[2]).toBeNull();
  });
  it('changing the role clears locked items and clamps the level', () => {
    const locked = makeItem('Locked', 100, {}, { roleLock: 'support' });
    let s = pickSetupItem({ ...emptyBuildSetup(), role: 'support' }, 0, locked);
    s = changeRole(s, 'none');
    expect(s.slots[0]).toBeNull();
    expect(changeRole({ ...emptyBuildSetup(), level: 20 }, 'mid').level).toBe(18);
    expect(changeRole(emptyBuildSetup(), 'top').level).toBe(11);
  });
  it('a role trigger item with role None switches the role', () => {
    const atlas = makeItem('Atlas', 400, {}, { roleLock: 'support', roleTrigger: true });
    const s = pickSetupItem(emptyBuildSetup(), 0, atlas);
    expect(s.role).toBe('support');
    expect(s.slots[0]).toBe(atlas);
  });
  it('a blocked penetration pick leaves the setup unchanged; replacing in its own slot works; elixir is exempt', () => {
    const pen = (n: string) => makeItem(n, 1000, { armorPenPercent: 0.3 });
    const a = pen('A');
    const b = pen('B');
    const s = pickSetupItem(emptyBuildSetup(), 0, a);
    expect(pickSetupItem(s, 1, b)).toBe(s);
    expect(pickSetupItem(s, 0, b).slots[0]).toBe(b);
    expect(pickSetupItem(s, ELIXIR_SLOT, b).elixir).toBe(b);
  });
  it('rejects duplicates, a second pair of boots and exclusive passives; the elixir is exempt', () => {
    const mk = (n: string, description: string, tags: string[] = []) => makeItem(n, 1000, {}, { description, tags });
    const b1 = mk('B1', '', ['Boots']);
    const b2 = mk('B2', '', ['Boots']);
    const l1 = mk('L1', '<passive>Lifeline</passive>');
    const l2 = mk('L2', '<passive>Lifeline</passive>');
    let s = pickSetupItem(pickSetupItem(emptyBuildSetup(), 0, b1), 1, l1);
    expect(pickSetupItem(s, 2, b1)).toBe(s);
    expect(pickSetupItem(s, 2, b2)).toBe(s);
    expect(pickSetupItem(s, 2, l2)).toBe(s);
    expect(pickSetupItem(s, 0, b2).slots[0]).toBe(b2);
    s = { ...emptyBuildSetup(), role: 'bot' };
    s = pickSetupItem(s, 6, b1);
    expect(pickSetupItem(s, 0, b2)).toBe(s);
    expect(pickSetupItem(s, ELIXIR_SLOT, b1).elixir).toBe(b1);
  });
  it('does not mutate the input', () => {
    const s = emptyBuildSetup();
    pickSetupItem(s, 0, sword);
    expect(s.slots[0]).toBeNull();
  });
});

describe('champion and buffs', () => {
  it('a different champion resets ranks and buffs, the same one keeps them', () => {
    let s = pickSetupChampion(emptyBuildSetup('you', 6), 'Annie');
    s = { ...toggleSetupBuff(s, 'k', true), abilityRanks: { Q: 3, W: 1, E: 1, R: 1 } };
    expect(s.checkedBuffs.has('k')).toBe(true);
    expect(pickSetupChampion(s, 'Annie')).toBe(s);
    const t = pickSetupChampion(s, 'Rumble');
    expect(t.champId).toBe('Rumble');
    expect(t.checkedBuffs.size).toBe(0);
    expect(t.abilityRanks).toEqual({ Q: 1, W: 1, E: 1, R: 1 });
    expect(toggleSetupBuff(s, 'k', false).checkedBuffs.size).toBe(0);
    expect(s.checkedBuffs.has('k')).toBe(true);
  });
});

describe('enemies', () => {
  it('adds up to the maximum with unique ids', () => {
    let e: ReturnType<typeof addEnemy> = [];
    for (let i = 0; i < 8; i++) e = addEnemy(e);
    expect(e).toHaveLength(MAX_ENEMIES);
    expect(new Set(e.map((x) => x.id)).size).toBe(MAX_ENEMIES);
  });
  it('ids stay stable and are not reused while others exist', () => {
    const e = addEnemy(addEnemy([]));
    expect(nextEnemyId(e.slice(1))).toBe('enemy-3');
    expect(nextEnemyId([])).toBe('enemy-1');
  });
  it('removing an enemy resets dangling targets only', () => {
    const e = addEnemy(addEnemy([]));
    const you = { ...emptyBuildSetup(), targetSource: e[0]!.id };
    const enemies = [{ ...e[0]!, targetSource: YOU_ID }, { ...e[1]!, targetSource: e[0]!.id }];
    const r = removeEnemy(you, enemies, e[0]!.id);
    expect(r.enemies.map((x) => x.id)).toEqual([e[1]!.id]);
    expect(r.you.targetSource).toBe(CUSTOM_TARGET);
    expect(r.enemies[0]!.targetSource).toBe(CUSTOM_TARGET);
    const keep = removeEnemy({ ...you, targetSource: e[1]!.id }, enemies, e[0]!.id);
    expect(keep.you.targetSource).toBe(e[1]!.id);
  });
});

describe('resolveTarget', () => {
  it('uses the manual inputs for custom, the selected combat stats otherwise (HP % and stacks stay)', () => {
    const s = { ...emptyBuildSetup(), target: { armor: 1, magicResist: 2, maxHp: 3, currentHpPercent: 40, stacks: 5 } };
    const sel = { total: { ...emptyStats(), armor: 100, magicResist: 60, hp: 2000 } };
    expect(resolveTarget(s, sel)).toEqual(s.target);
    expect(resolveTarget({ ...s, targetSource: 'enemy-1' }, sel)).toEqual({ armor: 100, magicResist: 60, maxHp: 2000, currentHpPercent: 40, stacks: 5 });
    expect(resolveTarget({ ...s, targetSource: 'enemy-1' }, null)).toEqual(s.target);
  });
});

describe('calculateSetup, buffs and Bot / Top role changes', () => {
  const champion: Champion = {
    id: 'Rumble', key: '68', name: 'Rumble', title: '', tags: [], image: 'Rumble.png',
    stats: {
      base: { hp: 600, mana: 100, hpRegen: 1, manaRegen: 1, armor: 30, magicResist: 30, attackDamage: 60, attackSpeed: 0.7, moveSpeed: 345, attackRange: 125, critChance: 0 },
      perLevel: { hp: 100, mana: 0, hpRegen: 0, manaRegen: 0, armor: 4, magicResist: 1.3, attackDamage: 3, attackSpeed: 0.02 },
    },
  };
  const rumble = buildChampionAbilities({ championId: 'Rumble', version: '1', patchFolder: '16.23', dd: rumbleFixture.dd, cd: rumbleFixture.cd });
  const sword = makeItem('Sword', 1000, { attackDamage: 40 });
  const boots = makeItem('Boots', 300, { moveSpeed: 25 }, { tags: ['Boots'] });

  it('calculateSetup uses level, slots (boots slot only for Bot) and elixir', () => {
    const base = { ...emptyBuildSetup(), level: 9, champId: 'Rumble' };
    const plain = calculateSetup(base, champion, [], null);
    expect(plain.level).toBe(9);
    const withSword = calculateSetup(pickSetupItem(base, 0, sword), champion, [], null);
    expect(withSword.total.attackDamage).toBeCloseTo(plain.total.attackDamage + 40, 6);
    const bootsSetup = { ...base, slots: base.slots.map((x, i) => (i === 6 ? boots : x)) };
    expect(calculateSetup(bootsSetup, champion, [], null).total.moveSpeed).toBe(plain.total.moveSpeed);
    expect(calculateSetup({ ...bootsSetup, role: 'bot' }, champion, [], null).total.moveSpeed).toBeGreaterThan(plain.total.moveSpeed);
  });

  it('setupBuffContribution and withAbilityBuffs', () => {
    const w = rumble.abilities.find((a) => a.slot === 'W')!;
    const ms = w.values.find((v) => v.kind === 'buff' && v.buffStat === 'moveSpeedPercent')!;
    const setup = { ...emptyBuildSetup(), level: 9, champId: 'Rumble', abilityRanks: { Q: 1, W: 3, E: 1, R: 0 } };
    const result = calculateSetup(setup, champion, [], null);
    expect(withAbilityBuffs(result, setupBuffContribution(setup, result, rumble.abilities))).toBeNull();
    expect(setupBuffContribution(setup, result, null).moveSpeedPercent).toBe(0);
    const checked = { ...setup, checkedBuffs: new Set([buffKey(w, ms)]) };
    const c = setupBuffContribution(checked, result, rumble.abilities);
    expect(c.moveSpeedPercent).toBeCloseTo(0.2, 5);
    const wb = withAbilityBuffs(result, c)!;
    expect(wb.total.moveSpeed).toBeCloseTo(result.total.moveSpeed * 1.2, 5);
    expect(setupBuffContribution({ ...checked, abilityRanks: { ...setup.abilityRanks, W: 0 } }, result, rumble.abilities).moveSpeedPercent).toBe(0);
  });

  it('changeRole to Bot moves boots into the boots slot, leaving Bot clears it', () => {
    let s = pickSetupItem(pickSetupItem(emptyBuildSetup(), 0, boots), 1, sword);
    s = changeRole(s, 'bot');
    expect(s.slots[0]).toBeNull();
    expect(s.slots[6]).toBe(boots);
    expect(s.slots[1]).toBe(sword);
    s = changeRole(s, 'none');
    expect(s.slots[6]).toBeNull();
    expect(s.slots[1]).toBe(sword);
  });

  it('leaving Top clamps a level above 18', () => {
    const top = changeRole({ ...emptyBuildSetup(), level: 19 }, 'top');
    expect(top.level).toBe(19);
    expect(changeRole(top, 'mid').level).toBe(18);
  });
});
