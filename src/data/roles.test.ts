import { describe, expect, it } from 'vitest';
import { normalizeItems, normalizeRoleQuests, parseRewardLines, roleLockFor, type RawItem } from './normalize';

const raw = (name: string, over: Partial<RawItem> = {}): RawItem => ({
  name,
  description: '',
  gold: { base: 100, total: 1000, sell: 700, purchasable: true },
  image: { full: 'x.png' },
  maps: { '11': true },
  tags: [],
  ...over,
});

const notBuyable = { base: 0, total: 0, sell: 0, purchasable: false };

const all: Record<string, RawItem> = {
  '1001': raw('Boots', { tags: ['Boots'] }),
  '3009': raw('Boots of Swiftness', { tags: ['Boots'], from: ['1001'] }),
  '3006': raw('Berserkers Greaves', { tags: ['Boots'], from: ['1001'] }),
  '3170': raw('Swiftmarch', { tags: ['Boots'], from: ['3009'] }),
  '3172': raw('Gunmetal Greaves', { tags: [], from: ['3006'] }),
  '3867': raw('Bounty of Worlds', { tags: ['GoldPer', 'Lane'], gold: notBuyable }),
  '3869': raw('Celestial Opposition', { tags: ['GoldPer'], from: ['3867'] }),
  '3865': raw('World Atlas', { tags: ['GoldPer', 'Lane'] }),
  '1101': raw('Scorchclaw Pup', { tags: ['Jungle'] }),
  '2003': raw('Health Potion', { tags: ['Jungle', 'Lane', 'Consumable'] }),
  '1055': raw('Dorans Blade', { tags: ['Lane'] }),
  '1200': raw('Top Lane Quest', { description: '<mainText>x</mainText>', gold: notBuyable }),
  '1221': raw('Top Lane Quest Reward', {
    description: "<mainText><br><br><font color = '#00FF00'>Rewards</font><br>• Increased level cap to 20<br>• Bonus gold</mainText>",
    gold: notBuyable,
  }),
  '1201': raw('Mid Lane Quest', { description: '<mainText>no rewards here</mainText>', gold: notBuyable }),
  '1206': raw('Mid Lane Quest Reward', {
    description: '<mainText><font>Rewards</font><br>• Upgrade boots to tier 3<br>• +8% bonus Attack Damage and Ability Power</mainText>',
    gold: notBuyable,
  }),
  '1205': raw('Jungle Quest Reward', { description: '', gold: notBuyable }),
  '1209': raw('Jungle Quest Reward', { description: '<mainText>Rewards<br>• Pets<br></mainText>', gold: notBuyable }),
};

describe('roleLockFor', () => {
  it('locks tier 3 boots to mid, also without the Boots tag', () => {
    expect(roleLockFor('3170', all['3170'], all)).toBe('mid');
    expect(roleLockFor('3172', all['3172'], all)).toBe('mid');
  });
  it('does not lock tier 1/2 boots', () => {
    expect(roleLockFor('1001', all['1001'], all)).toBeUndefined();
    expect(roleLockFor('3009', all['3009'], all)).toBeUndefined();
  });
  it('locks support upgrades and World Atlas', () => {
    expect(roleLockFor('3869', all['3869'], all)).toBe('support');
    expect(roleLockFor('3865', all['3865'], all)).toBe('support');
  });
  it('locks jungle pets but not potions or lane items', () => {
    expect(roleLockFor('1101', all['1101'], all)).toBe('jungle');
    expect(roleLockFor('2003', all['2003'], all)).toBeUndefined();
    expect(roleLockFor('1055', all['1055'], all)).toBeUndefined();
  });
  it('normalizeItems sets roleTrigger only for tier 3 boots and World Atlas', () => {
    const items = normalizeItems(all);
    const t = (n: string) => items.find((i) => i.name === n)?.roleTrigger;
    expect(t('Swiftmarch')).toBe(true);
    expect(t('Gunmetal Greaves')).toBe(true);
    expect(t('World Atlas')).toBe(true);
    expect(t('Celestial Opposition')).toBeUndefined();
    expect(t('Scorchclaw Pup')).toBeUndefined();
    expect(t('Boots')).toBeUndefined();
  });
  it('normalizeItems sets roleLock from the full record', () => {
    const items = normalizeItems(all);
    expect(items.find((i) => i.name === 'Swiftmarch')?.roleLock).toBe('mid');
    expect(items.find((i) => i.name === 'Boots')?.roleLock).toBeUndefined();
  });
});

describe('normalizeRoleQuests', () => {
  const q = normalizeRoleQuests(all);
  it('reads reward lines, preferring the Reward item', () => {
    expect(q.rewards.top).toEqual(['Increased level cap to 20', 'Bonus gold']);
    expect(q.rewards.mid).toHaveLength(2);
  });
  it('skips empty reward items and finds later ones', () => {
    expect(q.rewards.jungle).toEqual(['Pets']);
  });
  it('parses the mid percentage', () => {
    expect(q.midBonusPercent).toBeCloseTo(0.08);
  });
  it('leaves missing roles empty and mid null when unparsable', () => {
    expect(q.rewards.bot).toEqual([]);
    expect(normalizeRoleQuests({}).midBonusPercent).toBeNull();
  });
  it('parseRewardLines collapses whitespace', () => {
    expect(parseRewardLines('Rewards<br>•  Two   spaces  <b> here </b><br>• B')).toEqual(['Two spaces here', 'B']);
  });
  it('parseRewardLines handles no Rewards section', () => {
    expect(parseRewardLines('<mainText>nothing</mainText>')).toEqual([]);
  });
});
