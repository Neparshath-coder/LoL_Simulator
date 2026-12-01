import { describe, expect, it } from 'vitest';
import { mergeItemStats, parseDataDragonStats, parseDescriptionStats } from './itemParser';
import { emptyStats } from './stats';

describe('parseDescriptionStats', () => {
  it('parses flat stats', () => {
    const d = '<mainText><stats><attention>20</attention> Ability Haste<br><attention>18</attention> Lethality</stats><br><br></mainText>';
    expect(parseDescriptionStats(d)).toEqual({ abilityHaste: 20, lethality: 18 });
  });
  it('parses percent stats as fractions', () => {
    const d = '<stats><attention>35%</attention> Armor Penetration<br><attention>30%</attention> Attack Speed<br><attention>20%</attention> Critical Strike Chance</stats>';
    const r = parseDescriptionStats(d);
    expect(r.armorPenPercent).toBeCloseTo(0.35);
    expect(r.bonusAttackSpeed).toBeCloseTo(0.3);
    expect(r.critChance).toBeCloseTo(0.2);
  });
  it('distinguishes flat vs percent move speed and magic pen', () => {
    expect(parseDescriptionStats('<stats><attention>45</attention> Move Speed</stats>')).toEqual({ moveSpeed: 45 });
    expect(parseDescriptionStats('<stats><attention>4%</attention> Move Speed</stats>')).toEqual({ moveSpeedPercent: 0.04 });
    expect(parseDescriptionStats('<stats><attention>15</attention> Magic Penetration</stats>')).toEqual({ magicPenFlat: 15 });
    expect(parseDescriptionStats('<stats><attention>40%</attention> Magic Penetration</stats>')).toEqual({ magicPenPercent: 0.4 });
  });
  it('parses base regen, omnivamp, heal and shield power', () => {
    const d = '<stats><attention>100%</attention> Base Health Regen<br><attention>10%</attention> Omnivamp<br><attention>8%</attention> Heal and Shield Power</stats>';
    expect(parseDescriptionStats(d)).toEqual({ baseHpRegenPercent: 1, omnivamp: 0.1, healShieldPower: 0.08 });
  });
  it('ignores unknown stats and text outside the stats block', () => {
    const d = '<stats><attention>10</attention> Adaptive Force</stats><passive>Foo</passive> 99 Armor';
    expect(parseDescriptionStats(d)).toEqual({});
  });
  it('returns empty for descriptions without a stats block', () => {
    expect(parseDescriptionStats('')).toEqual({});
    expect(parseDescriptionStats('<mainText>Nothing</mainText>')).toEqual({});
  });
});

describe('parseDataDragonStats', () => {
  it('maps keys and keeps fractions as-is', () => {
    expect(parseDataDragonStats({ FlatPhysicalDamageMod: 55, PercentAttackSpeedMod: 0.25, Unknown: 3 }))
      .toEqual({ attackDamage: 55, bonusAttackSpeed: 0.25 });
  });
});

describe('mergeItemStats', () => {
  it('stats object wins, description fills gaps', () => {
    const r = mergeItemStats({ attackDamage: 55, moveSpeedPercent: 0.04 }, { attackDamage: 99, lethality: 18, moveSpeedPercent: 0.04 }, emptyStats());
    expect(r.attackDamage).toBe(55);
    expect(r.lethality).toBe(18);
    expect(r.moveSpeedPercent).toBe(0.04);
    expect(r.hp).toBe(0);
  });
});
