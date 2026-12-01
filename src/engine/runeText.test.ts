import { describe, expect, it } from 'vitest';
import { descriptionLines, resolveRuneText, TAG_KIND, STAT_COLOR_KINDS, type RuneTextContext } from './runeText';
import { STAT_COLOR } from '../components/statMeta';
import { STAT_KEYS } from './stats';
import { emptyStats } from './stats';

const ELECTROCUTE = "Hitting a champion with 3 <b>separate</b> attacks or abilities within 3s deals bonus <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_AdaptiveDmg'><font color='#48C4B7'>adaptive damage</font></lol-uikit-tooltipped-keyword>.<br><br>Damage: 70 - 240 (+0.1 bonus AD, +0.05 AP) damage.<br>Cooldown: 20s<br><br><i>'We called them the Thunderlords, for to speak of their lightning was to invite disaster.'</i>";
const DARK_HARVEST = "Damaging a Champion below 50% health deals <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_AdaptiveDmg'>adaptive damage</lol-uikit-tooltipped-keyword> and harvests their soul, permanently increasing Dark Harvest's damage by 11.<br><br>Dark Harvest damage: 30 (+11 damage per soul) (+0.1 bonus AD) (+0.05 AP)<br>Cooldown: 35s (resets to 1.0s on takedown)";
const GRASP = "Every 4s in combat, your next basic attack on a champion will:<li>Deal bonus magic damage equal to 3.5% of your max health<li>Heal you for 1.3% of your max health<li>Permanently increase your health by 5<br><rules><i>Ranged Champions:</i> Damage, healing, and permanent health gained are 40% effective.</rules>";
const AERY = "Damaging enemy champions with basic attacks or abilities sends Aery to them, dealing 10 - 50 based on level (+<scaleAP>0.05 AP</scaleAP>) (+<scaleAD>0.1 bonus AD</scaleAD>).<br><br>Empowering or protecting allies with abilities sends Aery to them, shielding them for 20 - 100 based on level (+<scaleAP>0.05 AP</scaleAP>) (+<scaleAD>0.1 bonus AD</scaleAD>).<br><br>Aery cannot be sent out again until she returns to you.";
const COMET = "Damaging a champion with an ability hurls a comet at their location, dealing increased damage based on distance.<br><br><lol-uikit-tooltipped-keyword key='LinkTooltip_Description_AdaptiveDmg'><font color='#48C4B7'>Adaptive Damage</font></lol-uikit-tooltipped-keyword>: 15 - 100 based on level (<scaleAP>+0.05 AP</scaleAP> and <scaleAD>+0.1 bonus AD</scaleAD>)<br>Cooldown: 20 - 8s<br><rules><br>Damage amplification scales up to 100% at 750 range.<br></rules>";

const ctx = (level: number): RuneTextContext => {
  const base = { ...emptyStats(), attackDamage: 60, hp: 1500 };
  const total = { ...emptyStats(), attackDamage: 140, abilityPower: 120, hp: 2000 };
  return { level, base, total };
};

describe('descriptionLines', () => {
  it('splits on br and li, strips tags, drops empty lines', () => {
    expect(descriptionLines(ELECTROCUTE)).toEqual([
      'Hitting a champion with 3 separate attacks or abilities within 3s deals bonus adaptive damage.',
      'Damage: 70 - 240 (+0.1 bonus AD, +0.05 AP) damage.',
      'Cooldown: 20s',
      "'We called them the Thunderlords, for to speak of their lightning was to invite disaster.'",
    ]);
    expect(descriptionLines(GRASP)).toHaveLength(5);
    expect(descriptionLines(GRASP)[1]).toBe('Deal bonus magic damage equal to 3.5% of your max health');
  });
  it('decodes entities', () => {
    expect(descriptionLines('a &amp; b&lt;c&gt;<br>&#39;x&#39; &quot;y&quot;')).toEqual(['a & b<c>', "'x' \"y\""]);
  });
});

describe('level ranges', () => {
  const line = (level: number) => resolveRuneText(ELECTROCUTE, ctx(level)).find((l) => l.text.startsWith('Damage'))!;
  it('interpolates linearly at levels 1, 9 and 18', () => {
    expect(line(1).notes[0].text).toContain('70 - 240 → 70.0 at level 1');
    expect(line(9).notes[0].text).toContain('70 - 240 → 150.0 at level 9');
    expect(line(18).notes[0].text).toContain('→ 240.0 at level 18');
  });
  it('handles hyphen ranges without spaces and decreasing ranges with units', () => {
    const [l] = resolveRuneText('Gain 1.8-4 Adaptive Force', ctx(18));
    expect(l.notes[0].text).toContain('→ 4.0 at level 18');
    const cd = resolveRuneText(COMET, ctx(18)).find((x) => x.text.startsWith('Cooldown'))!;
    expect(cd.notes[0].text).toContain('→ 8.0s at level 18');
    expect(resolveRuneText('Cooldown: 20 - 8s', ctx(1))[0].notes[0].text).toContain('→ 20.0s at level 1');
  });
  it('accepts an en dash and ignores hyphens inside words', () => {
    expect(resolveRuneText('Deals 10–50 damage', ctx(18))[0].notes[0].text).toContain('→ 50.0 at level 18');
    expect(resolveRuneText('Out-of-combat for 5-second windows', ctx(9))[0].notes).toEqual([]);
  });
});

describe('ratios and totals', () => {
  it('resolves ratios and sums the line total (Electrocute level 9 = 150 + 8 + 6)', () => {
    const l = resolveRuneText(ELECTROCUTE, ctx(9)).find((x) => x.text.startsWith('Damage'))!;
    expect(l.notes).toHaveLength(3);
    expect(l.notes[1].text).toBe('+0.1 bonus AD → 8.0 (0.1 × 80 bonus AD)');
    expect(l.notes[2].text).toContain('+0.05 AP → 6.0');
    expect(l.total).toBeCloseTo(164);
  });
  it('uses the number before the first ratio when there is no range (Dark Harvest)', () => {
    const l = resolveRuneText(DARK_HARVEST, ctx(9)).find((x) => x.text.startsWith('Dark Harvest damage'))!;
    expect(l.total).toBeCloseTo(30 + 8 + 6);
  });
  it('handles Aery (range plus scaleAP/scaleAD ratios)', () => {
    const lines = resolveRuneText(AERY, ctx(9));
    expect(lines[0].total).toBeCloseTo(10 + 40 * (8 / 17) + 6 + 8);
    expect(lines[1].total).toBeCloseTo(20 + 80 * (8 / 17) + 6 + 8);
  });
  it('resolves percent of max health (Grasp 3.5% of 2000 = 70)', () => {
    const l = resolveRuneText(GRASP, ctx(9));
    expect(l[1].notes[0].text).toContain('→ 70.0');
    expect(l[1].total).toBeNull();
    expect(l[2].notes[0].text).toContain('→ 26.0');
  });
  it('totals the Arcane Comet line', () => {
    const l = resolveRuneText(COMET, ctx(1)).find((x) => x.text.startsWith('Adaptive Damage'))!;
    expect(l.total).toBeCloseTo(15 + 6 + 8);
  });
  it('does not turn "50% health" or "100% at 750 range" into ratios', () => {
    const dh = resolveRuneText(DARK_HARVEST, ctx(9));
    expect(dh[0].notes).toEqual([]);
    expect(dh[0].total).toBeNull();
    const comet = resolveRuneText(COMET, ctx(9));
    const last = comet[comet.length - 1];
    expect(last.text).toContain('100% at 750 range');
    expect(last.notes).toEqual([]);
    expect(last.total).toBeNull();
  });
});

describe('without context and garbage input', () => {
  it('returns lines with no notes or totals for a null context', () => {
    const lines = resolveRuneText(ELECTROCUTE, null);
    expect(lines).toHaveLength(4);
    for (const l of lines) {
      expect(l.notes).toEqual([]);
      expect(l.total).toBeNull();
    }
  });
  it('never throws', () => {
    const junk: unknown[] = ['', '<<<>>>', '<br><br>', '&#99999999999;', '1 - ', '+ AD', null, undefined, 42, {}];
    for (const j of junk) {
      expect(() => resolveRuneText(j as string, ctx(5))).not.toThrow();
      expect(() => resolveRuneText(j as string, null)).not.toThrow();
      expect(() => descriptionLines(j as string)).not.toThrow();
    }
    expect(resolveRuneText('', ctx(5))).toEqual([]);
    expect(() => resolveRuneText('70 - 240 +0.1 AD', { level: NaN, total: emptyStats(), base: emptyStats() })).not.toThrow();
  });
});

describe('stat colour segments', () => {
  const seg = (html: string, line = 0) => resolveRuneText(html, ctx(9))[line].segments;
  const kindOf = (segs: { text: string; kind: string | null }[], t: string) => segs.find((x) => x.text.includes(t))?.kind;

  it('colours Electrocute: adaptive font tag and ratio terms in plain text', () => {
    const lines = resolveRuneText(ELECTROCUTE, ctx(9));
    expect(kindOf(lines[0].segments, 'adaptive damage')).toBe('adaptive');
    expect(kindOf(lines[1].segments, '+0.1 bonus AD')).toBe('ad');
    expect(kindOf(lines[1].segments, '+0.05 AP')).toBe('ap');
    expect(lines[1].notes.map((n) => n.kind)).toEqual([null, 'ad', 'ap']);
  });
  it('colours with a null context too', () => {
    expect(kindOf(resolveRuneText(ELECTROCUTE, null)[1].segments, '+0.05 AP')).toBe('ap');
  });
  it('uses scaleAP / scaleAD tags (Aery) and matches the hex case-insensitively', () => {
    const s = seg(AERY);
    expect(s.filter((x) => x.kind === 'ap').map((x) => x.text).join('')).toContain('0.05 AP');
    expect(s.filter((x) => x.kind === 'ad').map((x) => x.text).join('')).toContain('0.1 bonus AD');
    expect(seg("<font color='#48c4b7'>x</font>")[0].kind).toBe('adaptive');
    expect(seg('<font color="#FF0000">x</font>')[0].kind).toBeNull();
  });
  it('colours "3.5% of your max health" as health and leaves "50% health" plain', () => {
    expect(kindOf(seg(GRASP, 1), '3.5% of your max health')).toBe('health');
    expect(seg(DARK_HARVEST, 0).every((x) => x.kind === 'adaptive' || x.kind === null)).toBe(true);
    expect(kindOf(seg(DARK_HARVEST, 0), '50% health')).toBeNull();
  });
  it('innermost known tag wins and unknown tags have no kind', () => {
    const nested = seg('<scaleAD>a <scaleAP>b</scaleAP> c</scaleAD>');
    expect(nested.map((x) => [x.text, x.kind])).toEqual([['a ', 'ad'], ['b', 'ap'], [' c', 'ad']]);
    expect(seg('<foo>x</foo>').map((x) => x.kind)).toEqual([null]);
    expect(seg('<scaleAD><foo>x</foo></scaleAD>')[0].kind).toBe('ad');
    expect(TAG_KIND.get('constructor')).toBeUndefined();
  });
  it('joined segments equal text for every real string', () => {
    for (const html of [ELECTROCUTE, DARK_HARVEST, GRASP, AERY, COMET]) {
      for (const c of [ctx(9), null]) {
        for (const l of resolveRuneText(html, c)) expect(l.segments.map((x) => x.text).join('')).toBe(l.text);
      }
      expect(resolveRuneText(html, null).map((l) => l.text)).toEqual(descriptionLines(html));
    }
  });
  it('STAT_COLOR covers every stat key with a valid kind', () => {
    for (const k of STAT_KEYS) {
      expect(k in STAT_COLOR).toBe(true);
      const v = STAT_COLOR[k];
      if (v !== null) expect(STAT_COLOR_KINDS).toContain(v);
    }
    expect(STAT_COLOR_KINDS).toHaveLength(16);
  });
});

// Real Data Dragon 16.23.1 runesReforged.json longDesc strings
const GATHERING_STORM = "Every 10 min gain AP or AD, <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Adaptive'><font color='#48C4B7'>adaptive</font></lol-uikit-tooltipped-keyword>.<br><br><i>10 min</i>: + 8 AP or 5 AD <br><i>20 min</i>: + 24 AP or 14 AD<br><i>30 min</i>: + 48 AP or 29 AD<br><i>40 min</i>: + 80 AP or 48 AD<br><i>50 min</i>: + 120 AP or 72 AD<br><i>60 min</i>: + 168 AP or 101 AD<br>etc...";
const FLEET_FOOTWORK = "Attacking and moving builds Energy stacks. At 100 stacks, your next attack is Energized<br><br>Energized attacks heal you for 15 - 160 (+0.1 Bonus AD, +0.05 AP) and grant <speed>20% Move Speed</speed> for 1s.<br><br>For Ranged Champions, Healing is 60% effective and Move Speed is 75% effective. All healing is 15% effective against Minions.";
const GUARDIAN = "<i>Guard</i> allies within 350 units of you, and allies you target with spells for 2.5s. While <i>Guarding</i>, if you or the ally take more than a small amount of damage over the duration of the <i>Guard</i>, both of you gain a shield for 1.5s.<br><br>Cooldown: <scaleLevel>75 - 40</scaleLevel> seconds<br>Shield: <scaleLevel>40 - 150</scaleLevel> + <scaleAP>20%</scaleAP> of your ability power + <scalehealth>6%</scalehealth> of your bonus health<br>Proc Threshold: <scaleLevel>50 - 165</scaleLevel> postmitigation damage";
const SHIELD_BASH = "Whenever you gain a new shield,  your next basic attack against a champion deals <scaleLevel>5 - 30</scaleLevel> <scaleHealth>(+2.5% Bonus Health)</scaleHealth> <scaleMana>(+15.0% New Shield Amount)</scaleMana> bonus <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_Adaptive'><font color='#48C4B7'>adaptive</font></lol-uikit-tooltipped-keyword> damage.<br><br>You have up to 2s after the shield expires to use this effect.";
const LETHAL_TEMPO = "Attacking an enemy champion grants you [6% Melee || 4% Ranged] Attack Speed for 6 seconds, up to 6. At max stacks, deal [9 - 30 Melee || 6 - 24 Ranged] <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_AdaptiveDmg'>bonus adaptive damage On-Attack, increased by 1% per 1% Bonus Attack Speed</lol-uikit-tooltipped-keyword>.";

describe('real strings: flat bonuses, case, written-out stats, melee/ranged', () => {
  it('Gathering Storm: "+ 8 AP" is a flat bonus, no note', () => {
    for (const l of resolveRuneText(GATHERING_STORM, ctx(9))) {
      expect(l.notes).toEqual([]);
      expect(l.total).toBeNull();
    }
  });
  it('Fleet Footwork: "Bonus AD" is recognised case-insensitively', () => {
    const l = resolveRuneText(FLEET_FOOTWORK, ctx(9)).find((x) => x.text.includes('15 - 160'))!;
    expect(l.notes.map((n) => n.kind)).toEqual([null, 'ad', 'ap']);
    expect(l.total).toBeCloseTo(15 + 145 * (8 / 17) + 8 + 6);
  });
  it('Guardian: total = range + 20% ability power + 6% bonus health', () => {
    const l = resolveRuneText(GUARDIAN, ctx(9)).find((x) => x.text.startsWith('Shield:'))!;
    expect(l.notes.map((n) => n.kind)).toEqual([null, 'ap', 'health']);
    expect(l.total).toBeCloseTo(40 + 110 * (8 / 17) + 0.2 * 120 + 0.06 * 500);
    expect(l.segments.find((s) => s.text.includes('ability power'))?.kind).toBe('ap');
  });
  it('Shield Bash: Bonus Health is resolved but the unknown "New Shield Amount" term makes the total null', () => {
    const l = resolveRuneText(SHIELD_BASH, ctx(9)).find((x) => x.text.includes('5 - 30'))!;
    expect(l.notes.some((n) => n.kind === 'health' && n.text.includes('12.5'))).toBe(true);
    expect(l.total).toBeNull();
  });
  it('total is null when a "% of your X" term is not resolved', () => {
    const [l] = resolveRuneText('Deals 10 - 20 + 5% of your mystery stat (+0.1 AP)', ctx(9));
    expect(l.total).toBeNull();
    const [ok] = resolveRuneText('Deals 10 - 20 (+0.1 AP)', ctx(9));
    expect(ok.total).not.toBeNull();
  });
  it('Lethal Tempo: ranges are labelled melee / ranged', () => {
    const l = resolveRuneText(LETHAL_TEMPO, ctx(9)).find((x) => x.text.includes('9 - 30'))!;
    expect(l.notes[0].text.startsWith('melee: 9 - 30')).toBe(true);
    expect(l.notes[1].text.startsWith('ranged: 6 - 24')).toBe(true);
    expect(l.total).toBeNull();
  });
  it('segments still join to text for the real strings', () => {
    for (const html of [GATHERING_STORM, FLEET_FOOTWORK, GUARDIAN, SHIELD_BASH, LETHAL_TEMPO]) {
      for (const l of resolveRuneText(html, ctx(9))) expect(l.segments.map((x) => x.text).join('')).toBe(l.text);
    }
  });
});

const DEMOLISH = 'Your third attack against towers deals [85 (+28% max Health) Melee || 50 (+20% max Health) Ranged] bonus physical damage.<br><br>Cooldown: 30s';
const BISCUIT = 'Biscuit Delivery: Gain a Total Biscuit of Everlasting Will every 2 mins, until 6 min.<br><br>Biscuits restore 20 + 2% of your maximum health, increased by up to 100% based on missing Health. Consuming or selling a Biscuit permanently increases your max health by 30. ';

describe('totals that would be misleading are null', () => {
  it('Demolish: melee and ranged variants are not summed', () => {
    const l = resolveRuneText(DEMOLISH, ctx(9))[0];
    expect(l.notes.length).toBeGreaterThan(0);
    expect(l.total).toBeNull();
  });
  it('Biscuit Delivery: "increased by up to" means the value is only a minimum', () => {
    const l = resolveRuneText(BISCUIT, ctx(9)).find((x) => x.text.startsWith('Biscuits restore'))!;
    expect(l.notes.some((n) => n.text.includes('40.0'))).toBe(true);
    expect(l.total).toBeNull();
  });
});
