import { describe, expect, it } from 'vitest';
import type { Champion } from '../types';
import { makeItem, testChampion } from './fixtures';
import { emptyRunePage } from './runes';
import {
  CHAMPION_STACK_EFFECTS, belvethAttackSpeedPerStack, buildInputsNeeded, emptyStackInputs, parseGlory, sanitizeStackInputs, stackStats,
  type StackInputs,
} from './stacks';

// Raw Data Dragon item descriptions, patch 16.23.1.
const DARK_SEAL = "<mainText><stats><attention>15</attention> Ability Power<br><attention>50</attention> Health</stats><br><br><passive>Glory</passive><br><keyword>Takedowns</keyword> grant <passive>Glory</passive>, up to 10. 5 <passive>Glory</passive> is lost on death.<br>Gain <scaleAP>4 Ability Power</scaleAP> per <passive>Glory</passive>.</mainText>";
const MEJAI = "<mainText><stats><attention>20</attention> Ability Power<br><attention>100</attention> Health</stats><br><br><passive>Glory</passive><br><keyword>Takedowns</keyword> grant <passive>Glory</passive>, up to 25. 10 <passive>Glory</passive> is lost on death.<br>Gain <scaleAP>5 Ability Power</scaleAP> per <passive>Glory</passive> and <speed>10% Move Speed</speed> at 10 or higher <passive>Glory</passive>.</mainText>";

const inputs = (o: Partial<StackInputs> = {}): StackInputs => ({ ...emptyStackInputs(), ...o });
const run = (c: Champion, lvl: number, items: ReturnType<typeof makeItem>[], i: StackInputs) =>
  stackStats(c, lvl, items, emptyRunePage(), [], i, 'ad');
const ch = (id: string): Champion => ({ ...testChampion, id });
const darkSeal = makeItem('Dark Seal', 350, {}, { id: '1082', description: DARK_SEAL });
const mejai = makeItem('Mejai', 1500, {}, { id: '3041', description: MEJAI });
const hubris = makeItem('Hubris', 3000, {}, { id: '6697', description: 'x' });

describe('Glory with deaths', () => {
  it('parses the loss per death from the item text (0 when absent)', () => {
    expect(parseGlory(DARK_SEAL)?.lossPerDeath).toBe(5);
    expect(parseGlory(MEJAI)?.lossPerDeath).toBe(10);
    expect(parseGlory('Gain 4 Ability Power per Glory. Takedowns grant Glory, up to 10.')?.lossPerDeath).toBe(0);
  });
  it('Dark Seal loses 5 per death, clamps at 0 and is approx only with deaths', () => {
    const none = run(testChampion, 1, [darkSeal], inputs({ kills: 3 }));
    expect(none.stats.abilityPower).toBe(24);
    expect(none.effects[0].approx).toBe(false);
    const one = run(testChampion, 1, [darkSeal], inputs({ kills: 3, deaths: 1 }));
    expect(one.stats.abilityPower).toBe(4); // 6 - 5 = 1 Glory
    expect(one.effects[0].stacks).toBe(1);
    expect(one.effects[0].approx).toBe(true);
    expect(one.effects[0].summary).toContain('assumes deaths after the takedowns');
    expect(run(testChampion, 1, [darkSeal], inputs({ kills: 3, deaths: 5 })).stats.abilityPower).toBe(0);
  });
  it('uses the capped Glory before subtracting', () => {
    // 20 kills -> capped at 10, minus 5 per death
    expect(run(testChampion, 1, [darkSeal], inputs({ kills: 20, deaths: 1 })).effects[0].stacks).toBe(5);
  });
  it('Mejai loses 10 per death and the move speed threshold uses the reduced Glory', () => {
    const r = run(testChampion, 1, [mejai], inputs({ kills: 4 })); // 16 Glory
    expect(r.stats.moveSpeedPercent).toBeCloseTo(0.1);
    const d = run(testChampion, 1, [mejai], inputs({ kills: 4, deaths: 1 })); // 6 Glory
    expect(d.stats.abilityPower).toBe(30);
    expect(d.stats.moveSpeedPercent).toBe(0);
    expect(d.effects[0].approx).toBe(true);
    expect(run(testChampion, 1, [mejai], inputs({ kills: 1, deaths: 3 })).stats.abilityPower).toBe(0);
  });
});

describe('Hubris buff', () => {
  it('is on by default, off removes the AD but keeps the line', () => {
    expect(run(testChampion, 1, [hubris], inputs({ kills: 2 })).stats.attackDamage).toBe(21);
    const off = run(testChampion, 1, [hubris], inputs({ kills: 2, hubrisBuffActive: false }));
    expect(off.stats.attackDamage).toBe(0);
    expect(off.effects[0].summary).toContain('inactive');
  });
});

describe('champion passives', () => {
  it('Veigar: hits + 5 per takedown', () => {
    expect(run(ch('Veigar'), 1, [], inputs({ kills: 2, assists: 1, veigarSpellHits: 7 })).stats.abilityPower).toBe(22);
  });
  it("Bel'Veth: 2 per takedown, 2 per epic, 1 per large; exact attack speed per stack", () => {
    expect(belvethAttackSpeedPerStack(1)).toBeCloseTo(0.001);
    expect(belvethAttackSpeedPerStack(5)).toBeCloseTo(0.003);
    expect(belvethAttackSpeedPerStack(10)).toBeCloseTo(0.008);
    expect(belvethAttackSpeedPerStack(18)).toBeCloseTo(0.02);
    expect(belvethAttackSpeedPerStack(20)).toBeCloseTo(0.02);
    const r = run(ch('Belveth'), 18, [], inputs({ kills: 1, assists: 1, epicMonsters: 2, largeUnits: 3 }));
    expect(r.effects[0].stacks).toBe(2 * 2 + 2 * 2 + 3);
    expect(r.stats.bonusAttackSpeed).toBeCloseTo(11 * 0.02);
    expect(CHAMPION_STACK_EFFECTS.Belveth.stacksPerTakedown).toBe(2);
  });
  it('Sion: 15 per takedown or large unit, 4 per other unit', () => {
    const r = run(ch('Sion'), 1, [], inputs({ kills: 2, assists: 1, largeUnits: 2, otherUnitsKilled: 10 }));
    expect(r.stats.hp).toBe(15 * 5 + 40);
    expect(run(ch('Sion'), 1, [], inputs()).stats.hp).toBe(0);
  });
});

describe('inputs', () => {
  it('sanitize fills the new fields for old inputs and clamps them', () => {
    const old = { kills: 1, assists: 2, outOfCombat: false, minutes: 3, runeStacks: {} } as unknown as StackInputs;
    const s = sanitizeStackInputs(old);
    expect(s).toMatchObject({ deaths: 0, hubrisBuffActive: true, veigarSpellHits: 0, epicMonsters: 0, largeUnits: 0, otherUnitsKilled: 0 });
    const big = sanitizeStackInputs(inputs({ deaths: 1e9, veigarSpellHits: 1e9, epicMonsters: 1e9, largeUnits: 1e9, otherUnitsKilled: 1e9, hubrisBuffActive: false }));
    expect(big).toMatchObject({ deaths: 999, veigarSpellHits: 9999, epicMonsters: 999, largeUnits: 9999, otherUnitsKilled: 99999, hubrisBuffActive: false });
    expect(sanitizeStackInputs(inputs({ deaths: -2, largeUnits: NaN })).deaths).toBe(0);
  });
  it('buildInputsNeeded only asks for the needed inputs', () => {
    const none = { hubris: false, veigar: false, belveth: false, sion: false, largeUnits: false };
    expect(buildInputsNeeded(undefined, [])).toEqual(none);
    expect(buildInputsNeeded(testChampion, [])).toEqual(none);
    expect(buildInputsNeeded(testChampion, [hubris])).toEqual({ ...none, hubris: true });
    expect(buildInputsNeeded(ch('Veigar'), [])).toEqual({ ...none, veigar: true });
    expect(buildInputsNeeded(ch('Belveth'), [])).toEqual({ ...none, belveth: true, largeUnits: true });
    expect(buildInputsNeeded(ch('Sion'), [])).toEqual({ ...none, sion: true, largeUnits: true });
  });
});
