import { describe, expect, it } from 'vitest';
import type { Ability, AbilityValue } from '../types';
import { buildChampionAbilities } from './abilityParser';
import type { Json } from './abilityFormula';
import { annieFixture, apheliosFixture, rumbleFixture } from './abilityFixtures';
import type { AbilityContext } from './abilities';
import {
  abilityDescription, abilityRows, buffKey, defaultRanks, fmtNum, fmtRanks, groupBySlot, isSelectableBuff, prettyName, scalingText, slotMaxRanks, toTargetInputs, valueRows, weaponAttackRows,
} from './abilityView';
import { describeValue } from './abilities';
import { emptyStats } from './stats';

const parse = (id: string, f: { dd: Json; cd: Json }) => buildChampionAbilities({ championId: id, version: '1', patchFolder: '16.23', dd: f.dd, cd: f.cd });
const annie = parse('Annie', annieFixture);
const rumble = parse('Rumble', rumbleFixture);
const aphelios = parse('Aphelios', apheliosFixture);
const ctx = (ap = 0): AbilityContext => ({ base: emptyStats(), total: { ...emptyStats(), abilityPower: ap }, level: 9, target: { armor: 100, magicResist: 100, maxHp: 2000, currentHpPercent: 1 } });
const text = (rows: ReturnType<typeof abilityRows>, key: string) => rows.find((r) => r.key === key)?.parts.map((p) => p.text).join(' ');

describe('formatting', () => {
  it('fmtNum trims decimals', () => {
    expect(fmtNum(80)).toBe('80');
    expect(fmtNum(12.345)).toBe('12.35');
    expect(fmtNum(1400)).toBe('1,400');
    expect(fmtNum(-0.001)).toBe('0');
    expect(fmtNum(NaN)).toBe('?');
  });
  it('fmtRanks joins ranks or collapses equal ones', () => {
    expect(fmtRanks([80, 125, 170], '')).toBe('80 / 125 / 170');
    expect(fmtRanks([8, 8, 8], ' s')).toBe('8 s');
    expect(fmtRanks([5, 6], '%')).toBe('5 / 6%');
    expect(fmtRanks([])).toBe('');
  });
  it('prettyName splits lower-cased names', () => {
    expect(prettyName('Totaldamage')).toBe('Total damage');
    expect(prettyName('Shieldduration')).toBe('Shield duration');
    expect(prettyName('Total Damage')).toBe('Total Damage');
    expect(prettyName('Flatdamage')).toBe('Flat damage');
    expect(prettyName('Minidamagemin')).toBe('Mini damage min');
    expect(prettyName('Secondaryminionpenalty')).toBe('Secondary minion penalty');
    expect(prettyName('Numattacks')).toBe('Num attacks');
    expect(prettyName('Calculateddamage')).toBe('Calculated damage');
    expect(prettyName('Debuffduration')).toBe('Debuff duration');
    expect(prettyName('Overheatingheat')).toBe('Overheating heat');
    expect(prettyName('{Ee06b7fb}')).toBe('Unknown value');
  });
  it('scalingText shows ratios per rank', () => {
    const q = annie.abilities.find((a) => a.slot === 'Q')!;
    const v = q.values.find((x) => x.kind === 'damage')!;
    expect(scalingText(describeValue(v, 5, 9)!)).toBe('+80% AP');
  });
});

describe('abilityRows overview (all ranks)', () => {
  const q = annie.abilities.find((a) => a.slot === 'Q')!;
  const rows = abilityRows(q, { ctx: ctx() });
  it('shows the wiki style value with the damage type', () => {
    const r = rows.find((x) => x.group === 'value' && x.parts.some((p) => p.tone === 'magic'))!;
    expect(r.parts[0]!.text).toBe('80 / 125 / 170 / 215 / 260 (+80% AP)');
  });
  it('has cost, cooldown and per-rank damage / DPS', () => {
    expect(text(rows, 'cost')).toBe('60 / 65 / 70 / 75 / 80 Mana');
    expect(text(rows, 'cooldown')).toBe('4 s');
    expect(text(rows, 'total')).toContain('80 / 125');
    expect(rows.find((r) => r.key === 'dps')).toBeTruthy();
  });
  it('never has empty rows or rows without parts', () => {
    for (const a of [...annie.abilities, ...rumble.abilities, ...aphelios.abilities]) {
      for (const r of abilityRows(a, { ctx: ctx() })) { expect(r.parts.length).toBeGreaterThan(0); expect(r.label).not.toBe(''); }
    }
  });
});

describe('abilityRows build (one rank)', () => {
  const q = annie.abilities.find((a) => a.slot === 'Q')!;
  it('evaluates at the rank with AP and shows the value after resistances', () => {
    const rows = abilityRows(q, { ctx: ctx(100), rank: 3 });
    // 170 + 80% of 100 AP = 250; 100 MR halves it
    expect(text(rows, 'total')).toContain('250');
    expect(text(rows, 'total')).toContain('125 after resistances');
    expect(text(rows, 'dps')).toContain('62.5');
  });
  it('shows the cooldown after haste next to the base cooldown', () => {
    const c = ctx();
    c.total = { ...c.total, abilityHaste: 100 };
    const rows = abilityRows(q, { ctx: c, rank: 1 });
    expect(text(rows, 'cooldown')).toBe('2 s (base 4 s)');
  });
  it('percent of target health is an amount, not a percent', () => {
    const rq = rumble.abilities.find((a) => a.slot === 'Q')!;
    const rows = abilityRows(rq, { ctx: ctx(), rank: 3 });
    const hp = rows.find((r) => r.label === 'Health damage')!;
    expect(hp.parts[0]!.text).toBe('140');
  });
});

describe('values, flags and buffs', () => {
  it('marks unparsed values raw and flagged', () => {
    const v = { id: 'x', name: 'X', kind: 'other', expr: { t: 'unparsed', why: 'hashed name', raw: '{abc}' }, unparsed: true } as AbilityValue;
    const a = { ...annie.abilities[1]!, values: [v] } as Ability;
    const row = valueRows(a, a.values, { ctx: ctx() })[0]!;
    expect(row.parts[0]).toMatchObject({ text: '{abc}', unparsed: true });
    expect(row.parts[0]!.title).toContain('hashed name');
  });
  it('marks inferred damage types', () => {
    const rp = rumble.abilities.find((a) => a.slot === 'P')!;
    const rows = valueRows(rp, rp.values, { ctx: ctx() });
    expect(rows.some((r) => r.parts.some((p) => p.inferred && p.text.endsWith('?')))).toBe(true);
  });
  it('offers a checkbox key only for selectable self buffs in build mode', () => {
    const w = rumble.abilities.find((a) => a.slot === 'W')!;
    const ms = w.values.find((v) => v.kind === 'buff' && v.buffStat)!;
    const c = ctx();
    expect(isSelectableBuff(w, ms, c)).toBe(true);
    const rows = abilityRows(w, { ctx: c, rank: 3 });
    expect(rows.find((r) => r.buffId === buffKey(w, ms))).toBeTruthy();
    expect(abilityRows(w, { ctx: c }).some((r) => r.buffId)).toBe(false);
  });
  it('ally buffs are not selectable', () => {
    const e = annie.abilities.find((a) => a.slot === 'E')!;
    const ally = e.values.find((v) => v.kind === 'buff' && v.target === 'ally');
    if (ally) expect(isSelectableBuff(e, ally, ctx())).toBe(false);
  });
});

describe('helpers', () => {
  it('groups by slot and finds max ranks', () => {
    expect(groupBySlot(annie.abilities).map((g) => g.slot)).toEqual(['P', 'Q', 'W', 'E', 'R']);
    expect(slotMaxRanks(annie.abilities)).toEqual({ Q: 5, W: 5, E: 5, R: 3 });
    expect(defaultRanks()).toEqual({ Q: 1, W: 1, E: 1, R: 1 });
  });
  it('Aphelios keeps every weapon Q with its group and a weapon attack block', () => {
    const qs = aphelios.abilities.filter((a) => a.slot === 'Q');
    expect(qs.length).toBeGreaterThan(1);
    expect(qs.every((a) => a.group)).toBe(true);
    expect(qs.some((x) => x.weaponAttack)).toBe(true);
    for (const a of qs.filter((x) => x.weaponAttack)) expect(weaponAttackRows(a, { ctx: ctx() }).every((r) => r.parts.length > 0)).toBe(true);
  });
  it('description is plain text with named placeholders', () => {
    const q = annie.abilities.find((a) => a.slot === 'Q')!;
    const d = abilityDescription(q);
    expect(d).not.toMatch(/[<>{}]/);
    expect(d.length).toBeGreaterThan(10);
  });
});

describe('review fixes', () => {
  const q = annie.abilities.find((a) => a.slot === 'Q')!;
  it('shows tooltip-only damage values that count in the cast total', () => {
    const dmg = q.values.find((v) => v.kind === 'damage')!;
    const a = { ...q, values: [{ ...dmg, tooltipOnly: true }] } as Ability;
    const rows = abilityRows(a, { ctx: ctx(), rank: 1 });
    expect(rows.some((r) => r.group === 'value' && r.parts.some((p) => p.text === '(tooltip)'))).toBe(true);
  });
  it('still hides tooltip-only values that are not damage', () => {
    const v = { id: 'x', name: 'X', kind: 'other', expr: { t: 'num', v: 1 }, tooltipOnly: true } as AbilityValue;
    expect(valueRows(q, [v], { ctx: ctx() })).toHaveLength(0);
  });
  it('defaultRanks only spends points that exist', () => {
    expect(defaultRanks(1)).toEqual({ Q: 1, W: 0, E: 0, R: 0 });
    expect(defaultRanks(2)).toEqual({ Q: 1, W: 1, E: 0, R: 0 });
    expect(defaultRanks(3)).toEqual({ Q: 1, W: 1, E: 1, R: 0 });
    expect(defaultRanks(6)).toEqual({ Q: 1, W: 1, E: 1, R: 1 });
  });
  it('hides rank-specific info rows at rank 0 in build mode', () => {
    const rows = abilityRows(q, { ctx: ctx(), rank: 0 });
    for (const k of ['cost', 'cooldown', 'range', 'radius']) expect(rows.some((r) => r.key === k)).toBe(false);
  });
  it('drops the redundant percent sign in buff labels', () => {
    const w = rumble.abilities.find((a) => a.slot === 'W')!;
    const row = abilityRows(w, { ctx: ctx(), rank: 3 }).find((r) => r.label === 'Move speed')!;
    const t = row.parts.map((p) => p.text);
    expect(t.join(' ')).not.toMatch(/%.*%/);
  });
  it('shows JSON raw values as a script value placeholder', () => {
    const v = { id: 'x', name: 'X', kind: 'other', expr: { t: 'unparsed', why: 'script', raw: { name: 'ModesBonusMaxTraps' } }, unparsed: true } as AbilityValue;
    const row = valueRows(q, [v], { ctx: ctx() })[0]!;
    expect(row.parts[0]).toMatchObject({ text: 'script value', unparsed: true });
    const s = { ...v, raw: '{"name":"a"}' } as AbilityValue;
    expect(valueRows(q, [s], { ctx: ctx() })[0]!.parts[0]!.text).toBe('script value');
  });
  it('toTargetInputs converts and clamps current HP percent', () => {
    expect(toTargetInputs({ armor: 10, magicResist: 20, maxHp: 1000, currentHpPercent: 50 })).toEqual({ armor: 10, magicResist: 20, maxHp: 1000, currentHpPercent: 0.5 });
    expect(toTargetInputs({ armor: 0, magicResist: 0, maxHp: 1, currentHpPercent: 150 }).currentHpPercent).toBe(1);
    expect(toTargetInputs({ armor: 0, magicResist: 0, maxHp: 1, currentHpPercent: -5 }).currentHpPercent).toBe(0);
  });
});
