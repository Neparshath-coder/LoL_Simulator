import { describe, expect, it } from 'vitest';
import {
  FALLBACK_SHARD_VALUES, allShardValuesFromData, healthScalingAt, parseShardValues, shardAmountText, shardStats,
  type ShardValues,
} from './runes';

// Real longDesc strings of Community Dragon perks.json, patch 16.23.
const PERKS = [
  { id: 5003, name: 'Magic Resist', longDesc: '+8 Magic Resist' },
  { id: 5012, name: 'Resist Scaling', longDesc: '+1-8 Armor and Magic Resist (based on level)' },
  { id: 5002, name: 'Armor', longDesc: '+6 Armor' },
  { id: 5011, name: 'Health', longDesc: '+65 Health' },
  { id: 5013, name: 'Tenacity and Slow Resist', longDesc: '+15% Tenacity and Slow Resist' },
  { id: 5008, name: 'Adaptive Force', longDesc: "+9 <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Adaptive'><font color='#48C4B7'>Adaptive Force</font></lol-uikit-tooltipped-keyword>" },
  { id: 5001, name: 'Health Scaling', longDesc: '+10-180 Health (based on level)' },
  { id: 5007, name: 'Ability Haste', longDesc: "+8 <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_CDR'>Ability Haste</lol-uikit-tooltipped-keyword> " },
  { id: 5005, name: 'Attack Speed', longDesc: '+10% Attack Speed' },
  { id: 5010, name: 'Move Speed', longDesc: "+2.5% <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_MS'>Move Speed</lol-uikit-tooltipped-keyword>" },
];

describe('parseShardValues', () => {
  it('reads every field from the real 16.23 strings', () => {
    const { values, fromData } = parseShardValues(PERKS);
    expect(values).toEqual({
      adaptiveAP: 9, attackSpeed: 0.1, abilityHaste: 8, moveSpeedPercent: 0.025,
      healthScalingMin: 10, healthScalingMax: 180, health: 65, tenacity: 0.15,
    });
    expect(Object.values(fromData).every(Boolean)).toBe(true);
    expect(allShardValuesFromData({ source: 'patch', values, fromData })).toBe(true);
  });

  it('maps by perk id (5001 is Health Scaling, 5011 is Health)', () => {
    const { values } = parseShardValues([
      { id: 5001, longDesc: '+20-300 Health (based on level)' },
      { id: 5011, longDesc: '+70 Health' },
    ]);
    expect(values.healthScalingMin).toBe(20);
    expect(values.healthScalingMax).toBe(300);
    expect(values.health).toBe(70);
  });

  it('picks up changed numbers', () => {
    const { values } = parseShardValues([
      { id: 5008, longDesc: '+10 <font>Adaptive Force</font>' },
      { id: 5010, longDesc: '+3% Move Speed' },
    ]);
    expect(values.adaptiveAP).toBe(10);
    expect(values.moveSpeedPercent).toBe(0.03);
  });

  it('falls back per field when a string is malformed or missing', () => {
    const { values, fromData } = parseShardValues([
      { id: 5008, longDesc: 'Adaptive Force (no number)' },
      { id: 5005, longDesc: '+10 Attack Speed' },
      { id: 5007, longDesc: 12 },
      { id: 5001, longDesc: '+10 Health (based on level)' },
      { id: 5013, longDesc: '+20% Tenacity and Slow Resist' },
      null,
      'junk',
    ]);
    expect(values.adaptiveAP).toBe(FALLBACK_SHARD_VALUES.adaptiveAP);
    expect(values.attackSpeed).toBe(FALLBACK_SHARD_VALUES.attackSpeed);
    expect(values.abilityHaste).toBe(FALLBACK_SHARD_VALUES.abilityHaste);
    expect(values.healthScalingMax).toBe(FALLBACK_SHARD_VALUES.healthScalingMax);
    expect(values.health).toBe(FALLBACK_SHARD_VALUES.health);
    expect(values.tenacity).toBe(0.2);
    expect(fromData.tenacity).toBe(true);
    expect(fromData.adaptiveAP).toBe(false);
    expect(fromData.healthScalingMin).toBe(false);
    expect(allShardValuesFromData({ source: 'patch', values, fromData })).toBe(false);
  });

  it('gives the full fallback for non-arrays', () => {
    for (const bad of [null, undefined, {}, 'x', 5]) {
      const r = parseShardValues(bad);
      expect(r.values).toEqual(FALLBACK_SHARD_VALUES);
      expect(Object.values(r.fromData).some(Boolean)).toBe(false);
    }
  });
});

describe('shards with custom values', () => {
  const custom: ShardValues = {
    adaptiveAP: 10, attackSpeed: 0.12, abilityHaste: 9, moveSpeedPercent: 0.03,
    healthScalingMin: 20, healthScalingMax: 100, health: 80, tenacity: 0.2,
  };

  it('shardStats uses the given values', () => {
    const s = shardStats(['adaptive', 'attackSpeed', 'abilityHaste'], 1, 'ap', custom);
    expect(s).toMatchObject({ abilityPower: 10, bonusAttackSpeed: 0.12, abilityHaste: 9 });
    expect(shardStats(['adaptive', null, null], 1, 'ad', custom).attackDamage).toBe(6);
    expect(shardStats([null, 'moveSpeed', 'tenacity'], 1, 'ad', custom)).toMatchObject({ moveSpeedPercent: 0.03, tenacity: 0.2 });
    expect(shardStats(['health', null, null], 1, 'ad', custom).hp).toBe(80);
  });

  it('shardAmountText and descriptions use the given values', () => {
    expect(shardAmountText('adaptive', 1, 'ap', custom)?.text).toBe('+10 AP (adaptive: AP)');
    expect(shardAmountText('attackSpeed', 1, null, custom)?.text).toBe('+12% Attack Speed');
    expect(shardAmountText('healthScaling', 1, null, custom)?.text).toBe('+20 – 100 Health based on level');
  });

  it('health scaling is 10 at level 1, linear at 9 and 180 at 18 with the real 10-180 range', () => {
    expect(healthScalingAt(1)).toBe(10);
    expect(healthScalingAt(9)).toBeCloseTo(10 + (170 * 8) / 17);
    expect(healthScalingAt(18)).toBe(180);
    expect(healthScalingAt(9, custom)).toBeCloseTo(20 + (80 * 8) / 17);
  });
});

describe('source and trimming', () => {
  it('marks source patch when anything parsed, fallback otherwise', () => {
    expect(parseShardValues(PERKS).source).toBe('patch');
    expect(parseShardValues([]).source).toBe('fallback');
  });
  it('trims the text before matching', () => {
    expect(parseShardValues([{ id: 5011, longDesc: '  <b> </b> +70 Health ' }]).values.health).toBe(70);
  });
  it('adaptive AD is exactly 5.4', () => {
    expect(shardStats(['adaptive', null, null], 1, 'ad').attackDamage).toBe(5.4);
  });
});
