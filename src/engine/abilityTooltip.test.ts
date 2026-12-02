import { describe, expect, it } from 'vitest';
import { keywordLabels, leadingFormLabel, parseTokenName, parseTooltip } from './abilityTooltip';

describe('parseTokenName', () => {
  it('handles multipliers, spell prefixes and explicit indexes', () => {
    expect(parseTokenName(' TotalDamage ')).toEqual({ name: 'totaldamage', spell: undefined, mult: undefined, index: undefined });
    expect(parseTokenName('slowamount*100')).toMatchObject({ name: 'slowamount', mult: 100 });
    expect(parseTokenName('spell.gnarq:slowamount*-100')).toMatchObject({ name: 'slowamount', spell: 'gnarq', mult: -100 });
    expect(parseTokenName('shieldduration.1')).toMatchObject({ name: 'shieldduration', index: 1 });
  });
});

describe('parseTooltip', () => {
  it('finds the tag around a placeholder and the words around it', () => {
    const t = parseTooltip('Annie hurls a fireball, dealing <magicDamage>{{ totaldamage }} magic damage</magicDamage>. If the target dies, refunds Mana.{{ spellmodifierdescriptionappend }}');
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ name: 'totaldamage', tag: 'magicDamage' });
    expect(t[0]!.before).toContain('dealing');
    expect(t[0]!.after.startsWith(' magic damage')).toBe(true);
  });
  it('keeps the innermost meaningful tag, skips decorative tags and ignores cost / cooldown / localisation placeholders', () => {
    const t = parseTooltip('<keywordMajor>Danger Zone:</keywordMajor> <shield>{{ totalshield }} Shield</shield> for {{ shieldduration.1 }} seconds and <speed>{{ movespeed*100 }}% Move Speed</speed>. {{ cost }} {{ cooldown }} {{ Spell_X_{{ f1 }} }}');
    expect(t.map((x) => [x.name, x.tag])).toEqual([['totalshield', 'shield'], ['shieldduration', null], ['movespeed', 'speed']]);
    expect(t[2]!.mult).toBe(100);
    expect(t[1]!.after.startsWith(' seconds')).toBe(true);
  });
  it('cuts the context at sentence ends and line breaks, and shows other placeholders as #', () => {
    const t = parseTooltip('First sentence ends here. Slowing by {{ a }}% for {{ b }} seconds.<br />Next {{ c }} thing');
    expect(t[0]!.before).toBe('Slowing by ');
    expect(t[1]!.before).toBe('Slowing by #% for ');
    expect(t[2]!.before).toBe('Next ');
  });
});

describe('form labels', () => {
  it('reads the leading form label and all keyword labels', () => {
    expect(leadingFormLabel('<keywordMajor>Human Form:</keywordMajor> Nidalee throws')).toBe('Human Form');
    expect(leadingFormLabel('Nidalee throws <keywordMajor>Human Form:</keywordMajor>')).toBeNull();
    expect(keywordLabels('<keywordMajor>Human Form:</keywordMajor> a <keywordMajor>Cougar Form</keywordMajor>')).toEqual(['Human Form', 'Cougar Form']);
  });
});
