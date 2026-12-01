import { describe, expect, it } from 'vitest';
import { isUsableSnapshot } from './cache';
import { testChampion } from '../engine/fixtures';

const tree = { id: 1, key: 'T', name: 'T', icon: 't.png', slots: [] };
const roleQuests = { midBonusPercent: 0.08, rewards: { top: [], jungle: [], mid: [], bot: [], support: [] } };
const snap = { version: '1.0', champions: [testChampion], items: [], runeTrees: [tree], roleQuests };

describe('isUsableSnapshot', () => {
  it('accepts a complete snapshot of the same version', () => {
    expect(isUsableSnapshot(snap, '1.0')).toBe(true);
  });
  it('rejects a wrong version, missing arrays, or null', () => {
    expect(isUsableSnapshot(snap, '2.0')).toBe(false);
    expect(isUsableSnapshot({ ...snap, runeTrees: undefined }, '1.0')).toBe(false);
    expect(isUsableSnapshot({ ...snap, items: undefined }, '1.0')).toBe(false);
    expect(isUsableSnapshot(null, '1.0')).toBe(false);
  });
  it('requires roleQuests', () => {
    expect(isUsableSnapshot({ ...snap, roleQuests: undefined }, '1.0')).toBe(false);
  });
  it('rejects empty rune trees (miss on read, never written)', () => {
    expect(isUsableSnapshot({ ...snap, runeTrees: [] }, '1.0')).toBe(false);
  });
});
