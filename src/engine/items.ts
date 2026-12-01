import type { Item, StatBlock } from '../types';
import { addStats, emptyStats } from './stats';

export function sumItemStats(items: ReadonlyArray<Pick<Item, 'stats'>>): StatBlock {
  return items.reduce((acc, it) => addStats(acc, it.stats), emptyStats());
}

export function totalGold(items: ReadonlyArray<Pick<Item, 'gold'>>): number {
  return items.reduce((sum, it) => sum + it.gold.total, 0);
}
