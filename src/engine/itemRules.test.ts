import { describe, expect, it } from 'vitest';
import { makeItem } from './fixtures';
import { exclusivePassives, penGroups, pickBlockReason } from './itemRules';

const d = (name: string, description: string, stats = {}, tags: string[] = []) => makeItem(name, 1000, stats, { description, tags });

const lastWhisper = d('Last Whisper', '<stats><attention>20</attention> Attack Damage<br><attention>18%</attention> Armor Penetration</stats>');
const dominik = d("Lord Dominik's Regards", '<stats><attention>35%</attention> Armor Penetration</stats><br><passive>Giant Slayer</passive>');
const statPen = d('StatArmorPen', '', { armorPenPercent: 0.2 });
const cleaver = d('Black Cleaver', '<passive>Carve</passive> Dealing physical damage to champions reduces the target\'s <scaleArmor>Armor by 6%</scaleArmor> for 6 seconds. (stacks 5 times).');
const voidStaff = d('Void Staff', '<stats><attention>95</attention> Ability Power<br><attention>40%</attention> Magic Penetration</stats>');
const bloodletter = d("Bloodletter's Curse", 'Dealing magic damage with abilities or passives to champions reduces their <scaleMR>Magic Resist by 7.5%</scaleMR> for 6 seconds. (Stacks 4 times).');
const terminus = d('Terminus', 'Light Attacks grant Armor and Magic Resist for 5s. Dark Attacks grant <attention>10%</attention> Armor Penetration and Magic Penetration for 5s.');
const shadowflame = d('Shadowflame', '<stats><attention>110</attention> Ability Power<br><attention>15</attention> Magic Penetration</stats>');
const sorc = d("Sorcerer's Shoes", '<stats><attention>12</attention> Magic Penetration</stats>', {}, ['Boots']);
const spell = d("Spellslinger's Shoes", '<stats>20 Magic Penetration<br>8% Magic Penetration<br>45 Move Speed</stats>', { magicPenPercent: 0.08 }, ['Boots']);
const molten = d('Shield of Molten Stone', 'Increase your <scaleArmor>armor by 20%</scaleArmor>. When damaged, reduces damage.');

describe('penGroups', () => {
  it('armor items', () => {
    expect(penGroups(lastWhisper)).toEqual(['armor']);
    expect(penGroups(dominik)).toEqual(['armor']);
    expect(penGroups(statPen)).toEqual(['armor']);
    expect(penGroups(cleaver)).toEqual(['armor']);
  });
  it('magic items', () => {
    expect(penGroups(voidStaff)).toEqual(['magic']);
    expect(penGroups(bloodletter)).toEqual(['magic']);
    expect(penGroups(d('Stat', '', { magicPenPercent: 0.13 }))).toEqual(['magic']);
  });
  it('Terminus is in both groups', () => {
    expect(penGroups(terminus)).toEqual(['armor', 'magic']);
  });
  it('flat penetration, boots and armor increases never count', () => {
    expect(penGroups(shadowflame)).toEqual([]);
    expect(penGroups(sorc)).toEqual([]);
    expect(penGroups(spell)).toEqual([]);
    expect(penGroups(molten)).toEqual([]);
  });
});

describe('pickBlockReason', () => {
  it('blocks a second item of the same group, naming the held item', () => {
    expect(pickBlockReason(lastWhisper, [dominik, null], 1)).toBe("Only one armor penetration item per build (you have Lord Dominik's Regards)");
    expect(pickBlockReason(bloodletter, [voidStaff], 1)).toBe('Only one magic penetration item per build (you have Void Staff)');
  });
  it('allows different groups and unrelated items', () => {
    expect(pickBlockReason(voidStaff, [dominik], 1)).toBeNull();
    expect(pickBlockReason(shadowflame, [voidStaff], 1)).toBeNull();
  });
  it('allows replacing the conflicting item in its own slot', () => {
    expect(pickBlockReason(lastWhisper, [dominik], 0)).toBeNull();
  });
  it('Terminus conflicts with either group, both ways', () => {
    expect(pickBlockReason(terminus, [voidStaff], 1)).not.toBeNull();
    expect(pickBlockReason(terminus, [dominik], 1)).not.toBeNull();
    expect(pickBlockReason(dominik, [terminus], 1)).not.toBeNull();
    expect(pickBlockReason(voidStaff, [terminus], 1)).not.toBeNull();
  });
  it('boots never block and are never blocked', () => {
    expect(pickBlockReason(spell, [voidStaff], 6)).toBeNull();
    expect(pickBlockReason(voidStaff, [spell], 0)).toBeNull();
  });
});

const sterak = d("Sterak's Gage", '<passive>The Claws that Catch</passive> x<passive>Lifeline</passive> y');
const shieldbow = d('Immortal Shieldbow', '<passive>Lifeline</passive>');
const manamune = makeItem('Manamune', 2900, {}, { id: '3004', description: '<passive>Awe</passive> a<passive>Manaflow</passive>' });
const muramana = makeItem('Muramana', 2900, {}, { id: '3042', transformsFrom: '3004', description: '<passive>Awe</passive> a<passive>Shock</passive>' });
const archangel = makeItem("Archangel's Staff", 2900, {}, { id: '3003', description: '<passive>Awe</passive> a<passive>Manaflow</passive>' });
const seraph = makeItem("Seraph's Embrace", 2900, {}, { id: '3040', transformsFrom: '3003', description: '<passive>Lifeline</passive><passive>Awe</passive>' });
const tear = makeItem('Tear of the Goddess', 400, {}, { id: '3070', description: '<passive>Manaflow</passive> a<passive>Helping Hand</passive>' });
const doran = d("Doran's Shield", '<passive>Helping Hand</passive>');
const hydra = d('Ravenous Hydra', '<passive>Cleave</passive>');
const tiamat = d('Tiamat', '<passive>Cleave</passive>');
const zhonya = d("Zhonya's Hourglass", '<active>Time Stop:</active> x');
const seeker = d("Seeker's Armguard", '<active> time stop </active>');
const banshee = d("Banshee's Veil", '<passive>Annul</passive>');
const edge = d('Edge of Night', '<passive>Annul</passive>');
const mortal = d('Mortal Reminder', '<passive>Grievous Wounds</passive>');
const morello = d('Morellonomicon', '<passive>Grievous Wounds</passive>');
const awe1 = d('Awe1', '<passive>Awe</passive>');
const awe2 = d('Awe2', '<passive>Awe</passive>');
const berserkers = d("Berserker's Greaves", '', {}, ['Boots']);
const swifties = d('Boots of Swiftness', '', {}, ['Boots']);

describe('exclusivePassives', () => {
  it('reads passive and active names', () => {
    expect(exclusivePassives(sterak)).toEqual(['Lifeline']);
    expect(exclusivePassives(zhonya)).toEqual(['Time Stop']);
    expect(exclusivePassives(seeker)).toEqual(['time stop']);
    expect(exclusivePassives(mortal)).toEqual(['Grievous Wounds']);
    expect(exclusivePassives(doran)).toEqual([]);
  });
});

describe('uniqueness rules', () => {
  it('blocks duplicates, including via transformsFrom, for every item', () => {
    expect(pickBlockReason(mortal, [mortal], 1)).toBe('Already in your build (Mortal Reminder)');
    expect(pickBlockReason(manamune, [muramana], 1)).toBe('Already in your build (Muramana)');
    expect(pickBlockReason(seraph, [archangel], 1)).toBe("Already in your build (Archangel's Staff)");
  });
  it('allows replacing in the own slot', () => {
    expect(pickBlockReason(mortal, [mortal], 0)).toBeNull();
    expect(pickBlockReason(shieldbow, [sterak], 0)).toBeNull();
  });
  it('limits boots to one pair, including the bot boots slot', () => {
    const slots = [null, null, null, null, null, null, berserkers];
    expect(pickBlockReason(swifties, slots, 0)).toBe("Only one pair of boots per build (you have Berserker's Greaves)");
    expect(pickBlockReason(swifties, slots, 6)).toBeNull();
    expect(pickBlockReason(swifties, [berserkers, null, null, null, null, null, null], 6)).not.toBeNull();
    expect(pickBlockReason(swifties, [swifties, null, null, null, null, null, null], 3)).toBe('Already in your build (Boots of Swiftness)');
  });
  it('blocks exclusive passives with the description name', () => {
    expect(pickBlockReason(shieldbow, [sterak], 1)).toBe("Only one Lifeline item per build (you have Sterak's Gage)");
    expect(pickBlockReason(seraph, [sterak], 1)).not.toBeNull();
    expect(pickBlockReason(tiamat, [hydra], 1)).toBe('Only one Cleave item per build (you have Ravenous Hydra)');
    expect(pickBlockReason(seeker, [zhonya], 1)).toBe("Only one Time Stop item per build (you have Zhonya's Hourglass)");
    expect(pickBlockReason(edge, [banshee], 1)).toBe("Only one Annul item per build (you have Banshee's Veil)");
  });
  it('non-exclusive passives are allowed', () => {
    expect(pickBlockReason(awe2, [awe1], 1)).toBeNull();
    expect(pickBlockReason(doran, [tear], 1)).toBeNull();
    expect(pickBlockReason(seraph, [muramana], 1)).toBeNull();
  });
  it('tear exception: stacked tear items have no Manaflow', () => {
    expect(pickBlockReason(archangel, [muramana], 1)).toBeNull();
    expect(pickBlockReason(muramana, [archangel], 1)).toBeNull();
    expect(pickBlockReason(archangel, [manamune], 1)).toContain('Manaflow');
    expect(pickBlockReason(manamune, [tear], 1)).toContain('Manaflow');
    expect(pickBlockReason(tear, [manamune], 1)).toContain('Manaflow');
  });
  it('Quicksilver, Thorns and Grievous Wounds are exclusive', () => {
    const sash = d('Quicksilver Sash', '<active>Quicksilver</active>');
    const mercurial = d('Mercurial Scimitar', '<active>ACTIVE</active> x<active>Quicksilver</active>');
    expect(exclusivePassives(mercurial)).toEqual(['Quicksilver']);
    expect(pickBlockReason(mercurial, [sash], 1)).toBe('Only one Quicksilver item per build (you have Quicksilver Sash)');
    expect(pickBlockReason(d('Thornmail', '<passive>Thorns</passive>'), [d('Bramble Vest', '<passive>Thorns</passive>')], 1)).toContain('Thorns');
    expect(pickBlockReason(morello, [mortal], 1)).toBe('Only one Grievous Wounds item per build (you have Mortal Reminder)');
  });
  it('one support item per build, by roleLock rather than the GoldPer tag', () => {
    const atlas = d('World Atlas', '', {}, ['GoldPer', 'Lane']);
    atlas.roleLock = 'support';
    const bloodsong = d('Bloodsong', '', {}, ['GoldPer', 'Lane']);
    bloodsong.roleLock = 'support';
    expect(pickBlockReason(bloodsong, [atlas], 1)).toBe('Only one support item per build (you have World Atlas)');
    expect(pickBlockReason(bloodsong, [atlas], 0)).toBeNull();
    const stormsurge = d('Stormsurge', '', {}, ['GoldPer']);
    expect(pickBlockReason(stormsurge, [atlas], 1)).toBeNull();
    expect(pickBlockReason(atlas, [stormsurge], 1)).toBeNull();
  });
  it('one starter item per build', () => {
    const st = (n: string, desc = '') => makeItem(n, 450, {}, { description: desc, tags: ['Lane'], starter: true });
    const dShield = st("Doran's Shield", '<passive>Helping Hand</passive>');
    const dBlade = st("Doran's Blade");
    const seal = st('Dark Seal', '<passive>Glory</passive>');
    const mejai = makeItem("Mejai's Soulstealer", 1500, {}, { description: '<passive>Glory</passive>', from: ['Dark Seal'] });
    const longSword = makeItem('Long Sword', 350, {});
    const tear2 = makeItem('Tear', 400, {}, { description: '<passive>Manaflow</passive>' });
    expect(pickBlockReason(dBlade, [dShield], 1)).toBe("Only one starter item per build (you have Doran's Shield)");
    expect(pickBlockReason(mejai, [seal], 1)).toContain('Glory');
    expect(pickBlockReason(longSword, [dShield], 1)).toBeNull();
    expect(pickBlockReason(tear2, [dShield], 1)).toBeNull();
    expect(pickBlockReason(dBlade, [dShield], 0)).toBeNull();
    const cull = st('Cull');
    const dRing = st("Doran's Ring");
    const atlas = st('World Atlas');
    const pet = st('Scorchclaw Pup');
    expect(pickBlockReason(cull, [dBlade], 1)).toBeNull();
    expect(pickBlockReason(dBlade, [cull], 1)).toBeNull();
    expect(pickBlockReason(seal, [dRing], 1)).toBeNull();
    expect(pickBlockReason(dRing, [seal], 1)).toBeNull();
    expect(pickBlockReason(cull, [seal], 1)).toBeNull();
    expect(pickBlockReason(cull, [cull], 1)).toBe('Already in your build (Cull)');
    expect(pickBlockReason(mejai, [seal], 1)).toContain('Glory');
    expect(pickBlockReason(dBlade, [dRing], 1)).toContain('starter');
    expect(pickBlockReason(atlas, [dBlade], 1)).toContain('starter');
    expect(pickBlockReason(pet, [dBlade], 1)).toContain('starter');
  });
  it('reason order: duplicate, boots, penetration, passive', () => {
    const pen = '<stats>18% Armor Penetration</stats><passive>Lifeline</passive>';
    const held = d('Held', pen, {}, ['Boots']);
    const cand = d('Cand', pen, {}, ['Boots']);
    expect(pickBlockReason(held, [held], 1)).toContain('Already');
    expect(pickBlockReason(cand, [held], 1)).toContain('boots');
    expect(pickBlockReason(d('C2', pen), [d('H2', pen)], 1)).toContain('penetration');
    expect(pickBlockReason(shieldbow, [sterak], 1)).toContain('Lifeline');
  });
});
