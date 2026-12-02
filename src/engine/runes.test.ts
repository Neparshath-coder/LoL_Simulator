import { describe, expect, it } from 'vitest';
import type { Rune, RuneTree } from '../types';
import { testChampion } from './fixtures';
import {
  STAT_SHARDS, findRune, flatRuneStats, parseRevitalize, parseRevitalizeLowHealth, revitalizeLowHealthAmp, adaptiveType, emptyRunePage, hasAnyShard, healthScalingAt, isCompleteRunePage, isValidRunePage,
  pickPrimaryRune, pickSecondaryRune, pickShard, plainText, setPrimaryTree, setSecondaryTree, shardAmountText, shardStats,
} from './runes';
import { emptyStats } from './stats';

const rune = (id: number): Rune => ({ id, key: `R${id}`, name: `R${id}`, icon: `i${id}.png`, shortDesc: '', longDesc: '' });
const tree = (id: number): RuneTree => ({
  id, key: `T${id}`, name: `T${id}`, icon: `t${id}.png`,
  slots: [0, 1, 2, 3].map((s) => [rune(id * 100 + s * 10 + 1), rune(id * 100 + s * 10 + 2)]),
});
const trees = [tree(1), tree(2), tree(3)];
// tree 1 ids: keystones 101,102; row1 111,112; row2 121,122; row3 131,132

describe('healthScalingAt', () => {
  it('is 10 at level 1 and 180 at level 18, linear between', () => {
    expect(healthScalingAt(1)).toBe(10);
    expect(healthScalingAt(18)).toBe(180);
    expect(healthScalingAt(10)).toBeCloseTo(10 + (170 * 9) / 17);
  });
  it('clamps the level', () => {
    expect(healthScalingAt(0)).toBe(10);
    expect(healthScalingAt(30)).toBe(180);
  });
});

describe('STAT_SHARDS', () => {
  it('has 3 rows with the documented shards', () => {
    expect(STAT_SHARDS.map((r) => r.map((s) => s.id))).toEqual([
      ['adaptive', 'attackSpeed', 'abilityHaste'],
      ['adaptive', 'moveSpeed', 'healthScaling'],
      ['health', 'tenacity', 'healthScaling'],
    ]);
  });
});

describe('STAT_SHARDS icons', () => {
  it('every shard has a StatMods icon path', () => {
    for (const s of STAT_SHARDS.flat()) expect(s.icon).toMatch(/^perk-images\/StatMods\/StatMods\w+\.png$/);
  });
});

describe('shardAmountText', () => {
  it('describes each fixed shard with its colour kind', () => {
    expect(shardAmountText('attackSpeed', 5, 'ad')).toEqual({ text: '+10% Attack Speed', kind: 'as' });
    expect(shardAmountText('abilityHaste', 5, 'ad')).toEqual({ text: '+8 Ability Haste', kind: 'haste' });
    expect(shardAmountText('moveSpeed', 5, 'ad')).toEqual({ text: '+2.5% Move Speed', kind: 'ms' });
    expect(shardAmountText('health', 5, 'ad')).toEqual({ text: '+65 Health', kind: 'health' });
    expect(shardAmountText('tenacity', 5, 'ad')?.text).toContain('+15% Tenacity');
    expect(shardAmountText('tenacity', 5, 'ad')?.kind).toBe('status');
  });
  it('names the resolved adaptive type', () => {
    expect(shardAmountText('adaptive', 5, 'ap')).toEqual({ text: '+9 AP (adaptive: AP)', kind: 'ap' });
    expect(shardAmountText('adaptive', 5, 'ad')).toEqual({ text: '+5.4 AD (adaptive: AD)', kind: 'ad' });
  });
  it('gives generic text without an adaptive type', () => {
    expect(shardAmountText('adaptive', 5, null)).toEqual({ text: '+5.4 AD or +9 AP', kind: 'adaptive' });
    expect(shardAmountText('healthScaling', 5, null)).toEqual({ text: '+10 – 180 Health based on level', kind: 'health' });
    expect(shardAmountText('health', 5, null)).toEqual({ text: '+65 Health', kind: 'health' });
  });
  it('returns null for unknown ids', () => {
    expect(shardAmountText('nope', 5, 'ad')).toBeNull();
  });
  it('health scaling matches shardStats at levels 1, 9 and 18', () => {
    for (const lvl of [1, 9, 18]) {
      const hp = shardStats(['healthScaling'], lvl, 'ad').hp;
      const r = shardAmountText('healthScaling', lvl, 'ad')!;
      expect(r.kind).toBe('health');
      expect(r.text).toBe(`+${Number(hp.toFixed(1))} Health at level ${lvl} (linear, approx.)`);
    }
  });
});

describe('adaptiveType', () => {
  const stats = (ad: number, ap: number) => ({ ...emptyStats(), attackDamage: ad, abilityPower: ap });
  it('follows the larger item stat', () => {
    expect(adaptiveType(testChampion, stats(0, 50))).toBe('ap');
    expect(adaptiveType({ ...testChampion, tags: ['Mage'] }, stats(50, 0))).toBe('ad');
  });
  it('on a tie uses AP for a Mage first tag, otherwise AD', () => {
    expect(adaptiveType(testChampion, stats(0, 0))).toBe('ad');
    expect(adaptiveType(testChampion, stats(30, 30))).toBe('ad');
    expect(adaptiveType({ ...testChampion, tags: ['Mage', 'Support'] }, stats(0, 0))).toBe('ap');
    expect(adaptiveType({ ...testChampion, tags: ['Support', 'Mage'] }, stats(0, 0))).toBe('ad');
    expect(adaptiveType({ ...testChampion, tags: [] }, stats(0, 0))).toBe('ad');
  });
});

describe('shardStats', () => {
  it('returns zeros for no shards', () => {
    expect(shardStats([null, null, null], 5, 'ad')).toEqual(emptyStats());
  });
  it('maps each shard', () => {
    expect(shardStats(['attackSpeed', 'moveSpeed', 'health'], 1, 'ad')).toMatchObject({
      bonusAttackSpeed: 0.1, moveSpeedPercent: 0.025, hp: 65,
    });
    expect(shardStats(['abilityHaste', null, 'tenacity'], 1, 'ad')).toMatchObject({ abilityHaste: 8, tenacity: 0.15 });
  });
  it('scales health scaling by level (level 1 and 18)', () => {
    expect(shardStats([null, 'healthScaling', null], 1, 'ad').hp).toBe(10);
    expect(shardStats([null, 'healthScaling', null], 18, 'ad').hp).toBe(180);
    expect(shardStats([null, 'healthScaling', 'healthScaling'], 18, 'ad').hp).toBe(360);
  });
  it('resolves adaptive to AD or AP, and two adaptive shards stack', () => {
    expect(shardStats(['adaptive', null, null], 1, 'ad').attackDamage).toBe(5.4);
    expect(shardStats(['adaptive', null, null], 1, 'ap')).toMatchObject({ attackDamage: 0, abilityPower: 9 });
    expect(shardStats(['adaptive', 'adaptive', null], 1, 'ap').abilityPower).toBe(18);
    expect(shardStats(['adaptive', 'adaptive', null], 1, 'ad').attackDamage).toBeCloseTo(10.8);
  });
  it('ignores unknown ids', () => {
    expect(shardStats(['nope'], 1, 'ad')).toEqual(emptyStats());
  });
});

describe('rune page selection', () => {
  const t1 = trees[0];
  const t2 = trees[1];

  it('emptyRunePage has nothing chosen', () => {
    const p = emptyRunePage();
    expect(hasAnyShard(p)).toBe(false);
    expect(isValidRunePage(p, trees)).toBe(true);
    expect(isCompleteRunePage(p, trees)).toBe(false);
  });

  it('setPrimaryTree clears primary picks and a clashing secondary', () => {
    let p = setPrimaryTree(emptyRunePage(), 1);
    p = pickPrimaryRune(p, t1, 0, 101);
    p = pickPrimaryRune(p, t1, 2, 121);
    p = setSecondaryTree(p, 2);
    p = pickSecondaryRune(p, t2, 211);
    const changed = setPrimaryTree(p, 3);
    expect(changed.keystoneId).toBeNull();
    expect(changed.primaryRuneIds).toEqual([null, null, null]);
    expect(changed.secondaryTreeId).toBe(2);
    expect(changed.secondaryRuneIds).toEqual([211, null]);
    const clash = setPrimaryTree(p, 2);
    expect(clash.secondaryTreeId).toBeNull();
    expect(clash.secondaryRuneIds).toEqual([null, null]);
    expect(setPrimaryTree(p, 1)).toBe(p);
  });

  it('pickPrimaryRune sets, replaces, toggles off and rejects wrong rows', () => {
    let p = setPrimaryTree(emptyRunePage(), 1);
    p = pickPrimaryRune(p, t1, 0, 101);
    expect(p.keystoneId).toBe(101);
    p = pickPrimaryRune(p, t1, 0, 102);
    expect(p.keystoneId).toBe(102);
    p = pickPrimaryRune(p, t1, 1, 111);
    expect(p.primaryRuneIds).toEqual([111, null, null]);
    expect(pickPrimaryRune(p, t1, 2, 111)).toBe(p); // 111 is a row-1 rune
    p = pickPrimaryRune(p, t1, 1, 111);
    expect(p.primaryRuneIds).toEqual([null, null, null]);
    expect(pickPrimaryRune(p, t2, 0, 201)).toBe(p); // not the primary tree
  });

  it('setSecondaryTree ignores the primary tree and clears picks on change', () => {
    let p = setPrimaryTree(emptyRunePage(), 1);
    expect(setSecondaryTree(p, 1)).toBe(p);
    p = setSecondaryTree(p, 2);
    p = pickSecondaryRune(p, t2, 211);
    p = setSecondaryTree(p, 3);
    expect(p.secondaryRuneIds).toEqual([null, null]);
  });

  it('pickSecondaryRune: same row replaces, third row drops the oldest, keystones are rejected', () => {
    let p = setSecondaryTree(setPrimaryTree(emptyRunePage(), 1), 2);
    expect(pickSecondaryRune(p, t2, 201)).toBe(p); // keystone
    p = pickSecondaryRune(p, t2, 211);
    p = pickSecondaryRune(p, t2, 221);
    expect(p.secondaryRuneIds).toEqual([211, 221]);
    p = pickSecondaryRune(p, t2, 212); // same row as 211 -> replaces it
    expect(p.secondaryRuneIds).toEqual([221, 212]);
    p = pickSecondaryRune(p, t2, 231); // third row -> drops oldest (221)
    expect(p.secondaryRuneIds).toEqual([212, 231]);
    p = pickSecondaryRune(p, t2, 231); // toggle off
    expect(p.secondaryRuneIds).toEqual([212, null]);
    expect(isValidRunePage(p, trees)).toBe(true);
  });

  it('pickShard sets, toggles and rejects shards of the wrong row', () => {
    let p = pickShard(emptyRunePage(), 0, 'attackSpeed');
    expect(p.shardIds).toEqual(['attackSpeed', null, null]);
    expect(pickShard(p, 0, 'health')).toBe(p);
    p = pickShard(p, 0, 'attackSpeed');
    expect(hasAnyShard(p)).toBe(false);
    expect(hasAnyShard(pickShard(p, 2, 'healthScaling'))).toBe(true);
  });

  const full = {
    primaryTreeId: 1, keystoneId: 101, primaryRuneIds: [111, 121, 131],
    secondaryTreeId: 2, secondaryRuneIds: [211, 231], shardIds: ['adaptive', 'moveSpeed', 'health'],
  };

  it('isCompleteRunePage on a full valid page', () => {
    expect(isValidRunePage(full, trees)).toBe(true);
    expect(isCompleteRunePage(full, trees)).toBe(true);
  });

  it('rejects invalid pages', () => {
    expect(isValidRunePage({ ...full, secondaryTreeId: 1, secondaryRuneIds: [null, null] }, trees)).toBe(false);
    expect(isValidRunePage({ ...full, secondaryRuneIds: [211, 212] }, trees)).toBe(false); // same row
    expect(isValidRunePage({ ...full, secondaryRuneIds: [201, 211] }, trees)).toBe(false); // keystone
    expect(isValidRunePage({ ...full, secondaryRuneIds: [111, null] }, trees)).toBe(false); // wrong tree
    expect(isValidRunePage({ ...full, keystoneId: 111 }, trees)).toBe(false);
    expect(isValidRunePage({ ...full, primaryRuneIds: [121, 121, 131] }, trees)).toBe(false); // wrong row
    expect(isValidRunePage({ ...full, primaryTreeId: 99 }, trees)).toBe(false);
    expect(isValidRunePage({ ...full, shardIds: ['health', 'moveSpeed', 'health'] }, trees)).toBe(false);
    expect(isValidRunePage({ ...full, shardIds: ['adaptive'] }, trees)).toBe(false);
    expect(isCompleteRunePage({ ...full, shardIds: ['adaptive', null, 'health'] }, trees)).toBe(false);
  });
});

describe('findRune', () => {
  it('finds a rune in any tree or returns undefined', () => {
    expect(findRune(trees, 231)?.id).toBe(231);
    expect(findRune(trees, 999)).toBeUndefined();
    expect(findRune(trees, null)).toBeUndefined();
  });
});

describe('plainText', () => {
  it('strips tags, decodes entities and collapses whitespace', () => {
    expect(plainText('Deal <lol-uikit-tooltipped-keyword key="x">damage</lol-uikit-tooltipped-keyword><br>to  A &amp; B &lt;3'))
      .toBe('Deal damage to A & B <3');
  });
});

const REVITALIZE = 'Gain 5% Heal and Shield Power.<br><br>Heals and shields you cast or receive are 10% stronger on targets below 40% health.';
const revRune: Rune = { ...rune(8453), key: 'Revitalize', name: 'Revitalize', longDesc: REVITALIZE };
const revTrees: RuneTree[] = [
  { ...tree(1), slots: [[rune(101)], [rune(111), revRune], [rune(121)], [rune(131)]] },
  { ...tree(2), slots: [[rune(201)], [rune(211)], [rune(221), revRune], [rune(231)]] },
];

describe('parseRevitalize', () => {
  it('reads 5% from the real 16.23.1 text', () => {
    expect(parseRevitalize(REVITALIZE)).toBeCloseTo(0.05);
  });
  it('returns null when the text cannot be read', () => {
    expect(parseRevitalize('')).toBeNull();
    expect(parseRevitalize('Gain 5% Armor.')).toBeNull();
    expect(parseRevitalize(undefined as unknown as string)).toBeNull();
  });
});

describe('flatRuneStats', () => {
  it('adds Revitalize as a primary rune', () => {
    const page = { ...emptyRunePage(), primaryTreeId: 1, keystoneId: 101, primaryRuneIds: [8453, null, null] };
    expect(flatRuneStats(page, revTrees).healShieldPower).toBeCloseTo(0.05);
  });
  it('adds Revitalize as a secondary rune', () => {
    const page = { ...emptyRunePage(), primaryTreeId: 2, secondaryTreeId: 1, secondaryRuneIds: [8453, null] };
    expect(flatRuneStats(page, revTrees).healShieldPower).toBeCloseTo(0.05);
  });
  it('is zero when not chosen, and when the text cannot be parsed', () => {
    const none = { ...emptyRunePage(), primaryTreeId: 1, keystoneId: 101, primaryRuneIds: [111, null, null] };
    expect(flatRuneStats(none, revTrees).healShieldPower).toBe(0);
    const broken: RuneTree[] = [{ ...revTrees[0], slots: [[rune(101)], [{ ...revRune, longDesc: 'x' }], [], []] }];
    const page = { ...emptyRunePage(), primaryRuneIds: [8453, null, null] };
    expect(flatRuneStats(page, broken).healShieldPower).toBe(0);
  });
});

describe('parseRevitalizeLowHealth', () => {
  it('reads 10% / 40% from the real 16.23.1 text', () => {
    const r = parseRevitalizeLowHealth(REVITALIZE)!;
    expect(r.amp).toBeCloseTo(0.1);
    expect(r.threshold).toBeCloseTo(0.4);
  });
  it('returns null for garbage', () => {
    expect(parseRevitalizeLowHealth('')).toBeNull();
    expect(parseRevitalizeLowHealth('Gain 5% Armor.')).toBeNull();
    expect(parseRevitalizeLowHealth(undefined as unknown as string)).toBeNull();
  });
  it('revitalizeLowHealthAmp is 0 without the rune and 0.1 with it', () => {
    expect(revitalizeLowHealthAmp(emptyRunePage(), revTrees)).toBe(0);
    const page = { ...emptyRunePage(), primaryTreeId: 1, primaryRuneIds: [null, 8453, null] };
    expect(revitalizeLowHealthAmp(page, revTrees)).toBeCloseTo(0.1);
  });
});
