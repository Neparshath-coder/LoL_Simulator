import type { Champion, Item, StatBlock } from '../types';
import { emptyStats } from './stats';

/** Small hand-written fixtures for tests (not real patch data). */
export function makeItem(
  name: string,
  total: number,
  stats: Partial<StatBlock>,
  extra: Partial<Item> = {},
): Item {
  return {
    id: name,
    name,
    gold: { total, base: total, sell: Math.floor(total * 0.7) },
    stats: { ...emptyStats(), ...stats },
    tags: [],
    from: [],
    into: [],
    image: `${name}.png`,
    description: '',
    ...extra,
  };
}

export const testChampion: Champion = {
  id: 'Test',
  key: '1',
  name: 'Test',
  title: 'the Fixture',
  tags: ['Fighter'],
  image: 'Test.png',
  stats: {
    base: {
      hp: 600, mana: 300, hpRegen: 5, manaRegen: 8, armor: 30, magicResist: 32,
      attackDamage: 60, attackSpeed: 0.7, moveSpeed: 340, attackRange: 175, critChance: 0,
    },
    perLevel: {
      hp: 100, mana: 40, hpRegen: 0.5, manaRegen: 0.7, armor: 4, magicResist: 1.25,
      attackDamage: 3, attackSpeed: 0.02,
    },
  },
};
