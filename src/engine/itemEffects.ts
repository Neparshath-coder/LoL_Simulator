import type { Champion, Item, StatBlock } from '../types';
import { ABSOLUTE_MAX_LEVEL, MAX_LEVEL, MIN_LEVEL } from './champion';
import { plainText } from './runes';
import { ADAPTIVE_AD_PER_AP, MELEE_MAX_RANGE } from './stacks';
import { addStats, emptyStats } from './stats';

/**
 * Item passives and actives (permanent stats, situational stats, shields, extras).
 * See features/item-effects.md. Numbers are parsed from the Data Dragon description where it
 * contains them; otherwise the wiki constants below are used and the effect is marked 'wiki'.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ItemEffectInputs {
  /** Slider / number input values by slider id (see itemEffectSliders). Missing = default. */
  sliders: Record<string, number>;
  /** Situational effect checkboxes by effect id. Missing = the effect's default. */
  enabled: Record<string, boolean>;
}

export function emptyItemEffectInputs(): ItemEffectInputs {
  return { sliders: {}, enabled: {} };
}

export interface ItemEffectSlider {
  id: string;
  label: string;
  itemName: string;
  min: number;
  max: number;
  default: number;
}

/** Values that are not part of StatBlock. All fractions (0.1 = 10 %), combined multiplicatively. */
export interface ExtraStats {
  /** All outgoing damage. */
  damageAmp: number;
  abilityDamageAmp: number;
  attackDamageAmp: number;
  /** Outgoing and self heal/shield modifier (Actualizer), multiplicative with heal and shield power. */
  healShieldAmp: number;
  /** Modifier on heals and shields received (Spirit Visage, Immortal Path). */
  incomingHealShieldAmp: number;
  /** Revitalize: extra modifier on shields that trigger at low health (Lifeline). From the rune page, 0 without it. */
  lowHealthHealShieldAmp: number;
  /** Basic ability cooldowns progress this much faster (Actualizer 0.3). */
  basicCooldownProgression: number;
  /** Defender: incoming damage from attacks reduced by this fraction (Plated Steelcaps 0.10). */
  attackDamageReduction: number;
  /** Defender: incoming critical strike damage reduced by this fraction (Randuin's 0.30). */
  critDamageReduction: number;
  /** Defender: flat damage reduction per attack (Warden's Mail), at most `attackFlatReductionCap` of the attack. Largest value counts. */
  attackFlatReduction: number;
  attackFlatReductionCap: number;
  /** Attacker debuff: the target's armor is reduced by this fraction before penetration (Black Cleaver 0.30). */
  targetArmorReduction: number;
  /** Attacker debuff: the target takes this much more magic damage (Abyssal Mask 0.12). */
  targetMagicDamageTaken: number;
  /** Defender: attackers' attack speed is reduced by this fraction (Frozen Heart 0.20). */
  targetAttackSpeedSlow: number;
}

/** Extras that take the largest value instead of combining multiplicatively. */
const MAX_EXTRA_KEYS = ['attackFlatReduction', 'attackFlatReductionCap'] as const;
type MaxExtraKey = typeof MAX_EXTRA_KEYS[number];

const EXTRA_KEYS: ReadonlyArray<keyof ExtraStats> = [
  'damageAmp', 'abilityDamageAmp', 'attackDamageAmp', 'healShieldAmp', 'incomingHealShieldAmp', 'lowHealthHealShieldAmp', 'basicCooldownProgression',
  'attackDamageReduction', 'critDamageReduction', 'targetArmorReduction', 'targetMagicDamageTaken', 'targetAttackSpeedSlow',
];

export function emptyExtras(): ExtraStats {
  return {
    damageAmp: 0, abilityDamageAmp: 0, attackDamageAmp: 0, healShieldAmp: 0, incomingHealShieldAmp: 0, lowHealthHealShieldAmp: 0, basicCooldownProgression: 0,
    attackDamageReduction: 0, critDamageReduction: 0, attackFlatReduction: 0, attackFlatReductionCap: 0, targetArmorReduction: 0, targetMagicDamageTaken: 0, targetAttackSpeedSlow: 0,
  };
}

export type EffectKind = 'permanent' | 'situational';
export type EffectSource = 'datadragon' | 'wiki';
export type ShieldType = 'all' | 'physical' | 'magic';

export interface ItemEffectLine {
  id: string;
  itemName: string;
  name: string;
  kind: EffectKind;
  /** Permanent effects are always enabled. */
  enabled: boolean;
  /** Plain text, e.g. "+120 health (12% of 1000 item health)". */
  summary: string;
  source: EffectSource;
  /** True when a value rests on an approximation (shown as "(approx.)"). */
  approx: boolean;
}

export interface ShieldLine {
  id: string;
  itemName: string;
  name: string;
  type: ShieldType;
  raw: number;
  final: number;
  /** False when heal and shield power / modifiers do not apply (Bloodthirster). */
  scaled: boolean;
  /** Lifeline shield (triggers at low health): gets the Revitalize bonus when that rune is chosen (only when scaled). */
  lowHealth: boolean;
}

/** A self heal of an enabled situational effect (same scaling as a self shield). */
export interface HealLine {
  id: string;
  itemName: string;
  name: string;
  raw: number;
  final: number;
  /** Triggers at low health (Lifeline): gets the Revitalize bonus. */
  lowHealth: boolean;
}

// ---------------------------------------------------------------------------
// Constants (wiki, patch 16.23 / read 2026-12-01). Update on patch changes.
// ---------------------------------------------------------------------------

export const ITEM = {
  doransShield: '1054', doransRing: '1056', guardiansHorn: '2051', guardiansOrb: '3112',
  sterak: '3053', overlord: '2501', riftmaker: '4633', endlessHunger: '2517', manamune: '3004',
  archangel: '3003', winters: '3119', circlet: '2526', tear: '3070', warmog: '3083', rodOfAges: '6657',
  heartsteel: '3084', yunTal: '3032', dawncore: '6621', swiftmarch: '3170', spiritVisage: '3065',
  rabadon: '3089', maw: '3156', hexdrinker: '3155', shieldbow: '6673', bloodthirster: '3072',
  eclipse: '6692', kaenic: '2504', locket: '3190', chainlaced: '3173', armoredAdvance: '3174',
  protoplasm: '2525', actualizer: '2522', blackfire: '2503', shojin: '3161', hexplate: '3073',
  bandlepipes: '2524', terminus: '3302', jaksho: '6665', forceOfNature: '4401', voltaic: '6699',
  youmuu: '3142', mercurial: '3139', phage: '3044', blackCleaver: '3071', trinity: '3078',
  crimson: '3171', guinsoo: '3124', rapidFirecannon: '3094', stormrazor: '3095', deadMans: '3742',
  flowingWater: '6616', ardent: '3504', immortalPath: '3168', hauntingGuise: '3147', liandry: '6653',
  hexoptics: '2523', muramana: '3042', seraph: '3040', fimbulwinter: '3121', diadem: '2530',
  platedSteelcaps: '3047', randuin: '3143', wardensMail: '3082', deathsDance: '6333', abyssalMask: '8020', frozenHeart: '3110',
  elixirIron: '2138', elixirSorcery: '2139', elixirWrath: '2140',
  recurveBow: '1043', witsEnd: '3091', nashors: '3115', botrk: '3153', titanic: '3748', kraken: '6672',
  sheen: '3057', iceborn: '6662', bloodsong: '3877', essenceReaver: '3508', lichBane: '3100', duskAndDawn: '2510',
} as const;

/** Items with a Manaflow slider (extra max mana gained by hitting with abilities). */
export const MANAFLOW_ITEMS: ReadonlyArray<string> = [ITEM.tear, ITEM.archangel, ITEM.manamune, ITEM.winters, ITEM.circlet];
export const MANAFLOW_MAX_FALLBACK = 360;

export const WIKI = {
  sterakBaseAdPercent: 0.5,
  endlessHungerBase: 5,
  endlessHungerBonusAdMelee: 0.13,
  endlessHungerBonusAdRanged: 0.1,
  manamuneMaxManaPercent: 0.02,
  wintersBonusManaPercent: 0.15,
  circletHspPerBonusMana: 0.00005,
  seraphBonusManaPercent: 0.02,
  seraphShieldMaxManaPercent: 0.18,
  everlastingShield: { base: 100, currentMana: 0.045 },
  everlastingCrowdBonus: 0.8,
  yunTalPerStack: { melee: 0.004, ranged: 0.002 },
  yunTalMaxStacks: { melee: 63, ranged: 125 },
  yunTalCap: 0.25,
  heartsteel: { flat: 70, percent: 0.06, share: 0.1 },
  maxHeartsteelProcs: 100,
  mawShield: { melee: { base: 200, ad: 1.5 }, ranged: { base: 150, ad: 1.125 } },
  sterakShieldBonusHp: 0.6,
  // Level curves (CD items.cdtb.bin.json, patch 16.23, see features/item-effects.md "Level-scaled values").
  // CD items.cdtb.bin.json Items/3155 ShieldAmount: interpolation 110 -> 280, ranged x 0.75
  hexdrinker: { start: 110, end: 280, rangedMult: 0.75 },
  // CD items.cdtb.bin.json Items/6673 ShieldAmount: 400, +30 per level from 9, ranged x 0.8
  shieldbow: { level1: 400, perLevel: 30, from: 9, rangedMult: 0.8 },
  // CD items.cdtb.bin.json Items/3072 ShieldAmount: 165, +15 per level from 9
  bloodthirster: { level1: 165, perLevel: 15, from: 9 },
  eclipse: { melee: { base: 150, ad: 0.4 }, ranged: { base: 75, ad: 0.2 } },
  kaenicMaxHp: 0.15,
  // Locket: DD text "290 - 360"; the shape (level-1 value = min, (max - min) / 10 per level from 9) is CD Items/3190 ShieldAmount
  locket: [290, 360],
  locketFromLevel: 9,
  locketLevelSteps: 10,
  // CD items.cdtb.bin.json Items/3173 + Items/3174 ShieldAmount: 90, +10 per level from 9
  noxianShield: { level1: 90, perLevel: 10, from: 9, bonusHp: 0.08 },
  // CD items.cdtb.bin.json Items/2525: health interpolation 100 -> 300, heal interpolation 100 -> 400
  protoplasmHealth: { start: 100, end: 300 },
  protoplasmHeal: { start: 100, end: 400, bonusResist: 1.75 },
  deathsDanceDefyBonusAd: 0.75,
  wardensMailRockSolid: { flat: 15, cap: 0.2 },
  actualizerBase: 0.15,
  actualizerPerBonusMana: 0.005 / 100,
  actualizerBasicProgression: 0.3,
  mawOmnivamp: 0.1,
  endlessHungerOmnivamp: 0.15,
  riftmakerOmnivamp: { melee: 0.1, ranged: 0.06 },
  hexplateAs: { melee: 0.5, ranged: 0.25 },
  hexplateMs: { melee: 0.2, ranged: 0.1 },
  bandlepipesAs: { melee: 0.3, ranged: 0.2 },
  terminusStacks: 3,
  // CD items.cdtb.bin.json Items/3302 light armor / MR per stack: 6, +1 at level 11, +1 at level 14
  terminusLight: { level1: 6, additional: [{ level: 11, additional: 1 }, { level: 14, additional: 1 }] as ReadonlyArray<{ level: number; additional: number }> },
  terminusDarkPen: 0.1,
  voltaicLethality: { melee: 15, ranged: 12 },
  youmuuHaunt: { melee: 20, ranged: 10 },
  youmuuWraithStep: { melee: 0.2, ranged: 0.15 },
  mercurialMs: 0.5,
  rageMs: { melee: 20, ranged: 10 },
  crimsonMs: { melee: 0.1, ranged: 0.08 },
  rapidFirecannonCap: 150,
  // On-hit damage (League wiki pages of each item, read 2026-12-02, patch history up to V26.21). Data Dragon only has
  // empty placeholders for these; Recurve Bow and Guinsoo's are parsed from the text (parseOnHitBonus).
  witsEndOnHit: 45,
  nashorsOnHit: { base: 15, ap: 0.15 },
  terminusOnHit: { base: 30, bonusAd: 0.1, ap: 0.1 },
  botrkCurrentHp: { melee: 0.09, ranged: 0.06 },
  titanicMaxHp: { melee: 0.01, ranged: 0.005 },
  muramanaMaxMana: 0.012,
  /** Kraken Slayer Bring It Down (CD Items/6672): 150, +5 per level from 9, ranged x 0.8; +75 % at 0 % target health, every third attack. */
  krakenProc: { level1: 150, perLevel: 5, from: 9, rangedMult: 0.8 },
  krakenMaxMissingHealthBonus: 0.75,
  krakenEvery: 3,
  /** Guinsoo's Phantom Hit (fully stacked Seething Strike): every third attack applies on-hit twice -> average x4/3. */
  phantomHitFactor: 4 / 3,
  /** Spellblade: cooldown in seconds; per proc damage by item below. */
  spellbladeCooldown: 1.5,
} as const;

// ---------------------------------------------------------------------------
// Text parsers (plain text via plainText; all return null when the text does not match)
// ---------------------------------------------------------------------------

const num = (s: string): number => Number(s);
/** Percent text -> fraction, rounded to avoid float noise. */
const frac = (s: string): number => Math.round(Number(s) * 1e4) / 1e6;
const text = (html: string): string => plainText(html);

export const parseHealthRegen5 = (html: string): number | null => {
  const m = /Restores?\s+([\d.]+)\s+Health every 5 seconds/i.exec(text(html));
  return m ? num(m[1]) : null;
};
export const parseManaRegen5 = (html: string): number | null => {
  const m = /Restores?\s+([\d.]+)\s+Mana every 5 seconds/i.exec(text(html));
  return m ? num(m[1]) : null;
};
/** Doran's Ring: mana per second -> mana per 5 seconds. */
export const parseManaRegenPerSecond = (html: string): number | null => {
  const m = /Restores?\s+([\d.]+)\s+Mana every second/i.exec(text(html));
  return m ? num(m[1]) * 5 : null;
};
export const parseBasicHaste = (html: string): number | null => {
  const m = /Gain\s+([\d.]+)\s+Basic Ability Haste/i.exec(text(html));
  return m ? num(m[1]) : null;
};
export const parseUltimateHaste = (html: string): number | null => {
  const m = /Gain\s+([\d.]+)\s+Ultimate Ability Haste/i.exec(text(html));
  return m ? num(m[1]) : null;
};
export const parseSummonerHaste = (html: string): number | null => {
  const m = /Gain\s+([\d.]+)\s+Summoner Spell Haste/i.exec(text(html));
  return m ? num(m[1]) : null;
};
/** Overlord's Bloodmail Tyranny: fraction of bonus health as AD. */
export const parseTyranny = (html: string): number | null => {
  const m = /Gain\s+([\d.]+)%\s+of your bonus Health as Attack Damage/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Overlord's Bloodmail Retribution: max AD fraction. */
export const parseRetribution = (html: string): number | null => {
  const m = /up to\s+([\d.]+)%\s+increased Attack Damage/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Riftmaker Void Infusion: fraction of bonus health as AP. */
export const parseVoidInfusion = (html: string): number | null => {
  const m = /Gain\s+([\d.]+)%\s+of your bonus Health as Ability Power/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** "deal 2% bonus damage, up to 8%" (Riftmaker, Haunting Guise, Liandry's): the maximum. */
export const parseBonusDamageMax = (html: string): number | null => {
  const m = /deal\s+([\d.]+)%\s+bonus damage,\s*up to\s+([\d.]+)%/i.exec(text(html));
  return m ? frac(m[2]) : null;
};
/** Archangel's Staff Awe: fraction of bonus mana as AP. */
export const parseArchangelAwe = (html: string): number | null => {
  const m = /Gain Ability Power equal to\s+([\d.]+)%\s+bonus Mana/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Muramana Awe: fraction of maximum mana as bonus AD. */
export const parseMuramanaAwe = (html: string): number | null => {
  const m = /Gain\s+([\d.]+)%\s+max Mana as bonus Attack Damage/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Fimbulwinter Everlasting: shield increase when more than one enemy is nearby. */
export const parseEverlastingCrowdBonus = (html: string): number | null => {
  const m = /Shield is increased by\s+([\d.]+)%\s+if more than one enemy/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Warmog's Vitality: fraction of item health. */
export const parseWarmogVitality = (html: string): number | null => {
  const m = /equal to\s+([\d.]+)%\s+of your Item Health/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Manaflow max (Tear "up to 360", upgrades "at 360 max Mana"). */
export const parseManaflowMax = (html: string): number | null => {
  const m = /(?:up to|at)\s+(\d{2,4})(?:\s+max Mana|\.|\s*$)/i.exec(text(html));
  return m ? num(m[1]) : null;
};
export interface RodOfAgesData { health: number; mana: number; ap: number; maxStacks: number }
export const parseRodOfAges = (html: string): RodOfAgesData | null => {
  const m = /gains\s+([\d.]+)\s+Health,\s*([\d.]+)\s+Mana and\s+([\d.]+)\s+Ability Power every \d+ seconds up to\s+(\d+)\s+times/i.exec(text(html));
  return m ? { health: num(m[1]), mana: num(m[2]), ap: num(m[3]), maxStacks: num(m[4]) } : null;
};
export interface HeartsteelData { flat: number; percent: number; share: number }
export const parseHeartsteel = (html: string): HeartsteelData | null => {
  const m = /deals\s+([\d.]+)\s+plus\s+([\d.]+)%\s+of your max Health as bonus physical damage and grants\s+([\d.]+)%\s+of the damage as max Health/i.exec(text(html));
  return m ? { flat: num(m[1]), percent: frac(m[2]), share: frac(m[3]) } : null;
};
/** Yun Tal Practice Makes Lethal: crit cap. */
export const parseYunTalCap = (html: string): number | null => {
  const m = /Critical Strike Chance permanently up to\s+([\d.]+)%/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Yun Tal Flurry: attack speed. */
export const parseFlurry = (html: string): number | null => {
  const m = /gain\s+([\d.]+)%\s+Attack Speed for/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export interface DawncoreData { hsp: number; ap: number; per: number }
export const parseDawncore = (html: string): DawncoreData | null => {
  const m = /Gain\s+([\d.]+)%\s+Heal and Shield Power and\s+([\d.]+)\s+Ability Power per\s+([\d.]+)%\s+Base Mana Regen/i.exec(text(html));
  return m ? { hsp: frac(m[1]), ap: num(m[2]), per: frac(m[3]) } : null;
};
/** Swiftmarch Noxian Fervor: fraction of move speed as adaptive force. */
export const parseNoxianFervor = (html: string): number | null => {
  const m = /Gain\s+([\d.]+)%\s+of your Move Speed as Adaptive Force/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Spirit Visage Boundless Vitality: heals and shields on you increased by. */
export const parseBoundlessVitality = (html: string): number | null => {
  const m = /Heals and Shields on you are increased by\s+([\d.]+)%/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Rabadon's Magical Opus: total AP increase. */
export const parseMagicalOpus = (html: string): number | null => {
  const m = /Increases your total Ability Power by\s+([\d.]+)%/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Plated Steelcaps Plating: incoming attack damage reduction. */
export const parsePlating = (html: string): number | null => {
  const m = /Reduces incoming damage from Attacks by\s+([\d.]+)%/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Randuin's Resilience: incoming critical strike damage reduction. */
export const parseResilience = (html: string): number | null => {
  const m = /Receive\s+([\d.]+)%\s+less damage from Critical Strikes/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export interface CarveData { perStack: number; maxStacks: number }
/** Black Cleaver Carve: armor reduction per stack and the stack count. */
export const parseCarve = (html: string): CarveData | null => {
  const m = /Armor by\s+([\d.]+)%.*?\(stacks\s+(\d+)\s+times\)/i.exec(text(html));
  return m ? { perStack: frac(m[1]), maxStacks: num(m[2]) } : null;
};
/** Abyssal Mask Unmake: extra magic damage taken. */
export const parseUnmake = (html: string): number | null => {
  const m = /take\s+([\d.]+)%\s+more\s+magic damage/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Frozen Heart Winter's Caress: attack speed reduction of nearby champions. */
export const parseWintersCaress = (html: string): number | null => {
  const m = /Reduce the Attack Speed of nearby champions by\s+([\d.]+)%/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Rod of Ages: "Upon reaching max stacks, gain a level" (true) or null when the text no longer says so. */
export const parseRodOfAgesLevelUp = (html: string): true | null => (/gain a level/i.test(text(html)) ? true : null);
export const parseMawOmnivamp = (html: string): number | null => {
  const m = /([\d.]+)%\s+Omnivamp until end of combat/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
/** Locket Devotion: shield range. */
export const parseDevotion = (html: string): [number, number] | null => {
  const m = /([\d.]+)\s*-\s*([\d.]+)\s+Shield/i.exec(text(html));
  return m ? [num(m[1]), num(m[2])] : null;
};
export const parseBlackfire = (html: string): number | null => {
  const m = /gain\s+([\d.]+)%\s+Ability Power/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export interface FocusedWillData { perStack: number; maxStacks: number }
export const parseFocusedWill = (html: string): FocusedWillData | null => {
  const m = /Ability and Passive damage by\s+([\d.]+)%.*?\(stacks\s+(\d+)\s+times\)/i.exec(text(html));
  return m ? { perStack: frac(m[1]), maxStacks: num(m[2]) } : null;
};
export const parseSeethingStrike = (html: string): FocusedWillData | null => {
  const m = /Attacks grant\s+([\d.]+)%\s+Attack Speed for\s+[\d.]+ seconds\.\s*\(stacks\s+(\d+)\s+times\)/i.exec(text(html));
  return m ? { perStack: frac(m[1]), maxStacks: num(m[2]) } : null;
};
export const parseSanctify = (html: string): number | null => {
  const m = /granting\s+([\d.]+)%\s+Attack Speed/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export const parseFanfareMoveSpeed = (html: string): number | null => {
  const m = /Fanfare grants you\s+([\d.]+)\s+Move Speed/i.exec(text(html));
  return m ? num(m[1]) : null;
};
export const parseSharpshooter = (html: string): number | null => {
  const m = /gains\s+([\d.]+)%\s+bonus Attack Range/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export const parseBolt = (html: string): number | null => {
  const m = /grants\s+([\d.]+)%\s+Movement Speed/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export const parseShipwrecker = (html: string): number | null => {
  const m = /build up to\s+([\d.]+)\s+bonus Move Speed/i.exec(text(html));
  return m ? num(m[1]) : null;
};
export const parseQuicken = (html: string): number | null => {
  const m = /Attacking grants\s+([\d.]+)\s+Move Speed for/i.exec(text(html));
  return m ? num(m[1]) : null;
};
export interface RapidsData { ap: number; haste: number }
export const parseRapids = (html: string): RapidsData | null => {
  const m = /grants you both\s+([\d.]+)\s+Ability Power and\s+([\d.]+)\s+Ability Haste/i.exec(text(html));
  return m ? { ap: num(m[1]), haste: num(m[2]) } : null;
};
export interface ProtoplasmData { moveSpeed: number; tenacity: number }
export const parseProtoplasm = (html: string): ProtoplasmData | null => {
  const m = /([\d.]+)%\s+Move Speed,?\s+and\s+([\d.]+)%\s+Tenacity/i.exec(text(html));
  return m ? { moveSpeed: frac(m[1]), tenacity: frac(m[2]) } : null;
};
export const parseActualizerProgression = (html: string): number | null => {
  const m = /basic ability cooldowns progress\s+([\d.]+)%\s+faster/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export const parseMagnification = (html: string): number | null => {
  const m = /Deal up to\s+([\d.]+)%\s+increased damage with Attacks/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export const parseArcaneAim = (html: string): number | null => {
  const m = /gain\s+([\d.]+)\s+additional attack range/i.exec(text(html));
  return m ? num(m[1]) : null;
};
export const parseJakSho = (html: string): number | null => {
  const m = /increase your bonus Armor and Magic Resist by\s+([\d.]+)%/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export interface SteadfastData { magicResist: number; moveSpeed: number }
export const parseSteadfast = (html: string): SteadfastData | null => {
  const m = /Gain\s+([\d.]+)\s+Magic Resist and\s+([\d.]+)%\s+bonus Move Speed/i.exec(text(html));
  return m ? { magicResist: num(m[1]), moveSpeed: frac(m[2]) } : null;
};
export const parseDarkPen = (html: string): number | null => {
  const m = /Dark Attacks grant\s+([\d.]+)%\s+Armor Penetration and Magic Penetration/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export const parseImmortalAbove = (html: string): number | null => {
  const m = /above half Health,\s*deal\s+([\d.]+)%\s+increased damage/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export const parseImmortalBelow = (html: string): number | null => {
  const m = /below half Health,\s*gain\s+([\d.]+)%\s+increased healing, shielding/i.exec(text(html));
  return m ? frac(m[1]) : null;
};
export interface ElixirIronData { health: number; tenacity: number }
export const parseElixirIron = (html: string): ElixirIronData | null => {
  const m = /Grants\s+([\d.]+)\s+Health,\s*([\d.]+)%\s+Tenacity/i.exec(text(html));
  return m ? { health: num(m[1]), tenacity: frac(m[2]) } : null;
};
export interface ElixirSorceryData { ap: number; manaRegen: number }
export const parseElixirSorcery = (html: string): ElixirSorceryData | null => {
  const m = /Grants\s+([\d.]+)\s+Ability Power and\s+([\d.]+)%\s+Mana Regen/i.exec(text(html));
  return m ? { ap: num(m[1]), manaRegen: frac(m[2]) } : null;
};
export interface OnHitBonus { amount: number; type: 'physical' | 'magic' }
/** Recurve Bow / Guinsoo's: "Attacks deal 15 bonus physical damage" (not "... to minions"). */
export const parseOnHitBonus = (html: string): OnHitBonus | null => {
  const m = /Attacks deal\s+([\d.]+)\s+bonus\s+(physical|magic)\s+damage(?!\s+to minions)/i.exec(text(html));
  return m ? { amount: num(m[1]), type: m[2].toLowerCase() as 'physical' | 'magic' } : null;
};
export const parseElixirWrath = (html: string): number | null => {
  const m = /Grants\s+([\d.]+)\s+Attack Damage/i.exec(text(html));
  return m ? num(m[1]) : null;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Spellblade damage per proc (wiki, read 2026-12-02): share of base AD, of AP and a flat part. Essence Reaver adds up to 50 by crit chance. */
export const SPELLBLADE: Readonly<Record<string, { name: string; baseAd: number; ap: number; type: 'physical' | 'magic'; critFlat?: number }>> = {
  [ITEM.sheen]: { name: 'Sheen', baseAd: 1, ap: 0, type: 'physical' },
  [ITEM.trinity]: { name: 'Trinity Force', baseAd: 2, ap: 0, type: 'physical' },
  [ITEM.iceborn]: { name: 'Iceborn Gauntlet', baseAd: 1.5, ap: 0, type: 'physical' },
  [ITEM.bloodsong]: { name: 'Bloodsong', baseAd: 1, ap: 0, type: 'physical' },
  [ITEM.essenceReaver]: { name: 'Essence Reaver', baseAd: 1.25, ap: 0, type: 'physical', critFlat: 50 },
  [ITEM.lichBane]: { name: 'Lich Bane', baseAd: 0.75, ap: 0.45, type: 'magic' },
  [ITEM.duskAndDawn]: { name: 'Dusk and Dawn', baseAd: 0.75, ap: 0.1, type: 'magic' },
};

/** Levels of the Top role quest go up to 20; anything outside 1..20 is clamped. */
const curveLevel = (level: number): number => (Number.isFinite(level) ? Math.min(Math.max(level, MIN_LEVEL), ABSOLUTE_MAX_LEVEL) : MIN_LEVEL);

/** Game curve "ByCharLevelInterpolation": linear from level 1 to 18, same slope past 18 (up to 20). */
export function byLevelInterpolation(start: number, end: number, level: number): number {
  return start + ((end - start) * (curveLevel(level) - MIN_LEVEL)) / (MAX_LEVEL - MIN_LEVEL);
}

export interface LevelBreakpoint {
  level: number;
  /** Added for every level from `level` on (counting `level` itself). */
  perLevel?: number;
  /** One step added from `level` on. */
  additional?: number;
}

/** Game curve "ByCharLevelBreakpoints": level-1 value plus every breakpoint reached at this level. */
export function byLevelBreakpoints(level1: number, breakpoints: ReadonlyArray<LevelBreakpoint>, level: number): number {
  const l = curveLevel(level);
  let v = level1;
  for (const b of breakpoints) if (b.level <= l) v += (b.perLevel ?? 0) * (l - b.level + 1) + (b.additional ?? 0);
  return v;
}

const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();
const pct = (fraction: number): string => `${Math.round(fraction * 1e4) / 100}%`;
const clampInt = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, Math.floor(v)));

/** Terminus Light stacks: armor and magic resist per stack by level (game-data breakpoints). */
export function terminusLightPerStack(level: number): number {
  return byLevelBreakpoints(WIKI.terminusLight.level1, WIKI.terminusLight.additional, level);
}

// ---------------------------------------------------------------------------
// Effect definitions
// ---------------------------------------------------------------------------

export interface ShieldContext {
  /** Situational total stats. */
  total: StatBlock;
  base: StatBlock;
  level: number;
  melee: boolean;
}
export interface ShieldRaw { raw: number; type: ShieldType; scaled: boolean; /** Triggers at low health (Lifeline), Revitalize applies. */ lowHealth?: boolean }

export interface HealRaw { raw: number; /** Triggers at low health (Lifeline), Revitalize applies. */ lowHealth?: boolean }

interface Work {
  /** base + item stats + runes + stacks (before any passive). */
  pre: StatBlock;
  /** Stats added by effects so far. */
  add: StatBlock;
  factors: Record<keyof ExtraStats, number>;
  maxes: Record<MaxExtraKey, number>;
  cur: () => StatBlock;
  mult: (key: keyof ExtraStats, x: number) => void;
  /** Largest value wins (flat reductions). */
  max: (key: MaxExtraKey, x: number) => void;
}

export interface EffectContext {
  level: number;
  melee: boolean;
  adaptive: 'ad' | 'ap';
  /** Champion stats at level, no items. */
  base: StatBlock;
  /** Sum of the item stats' health (Warmog's). */
  itemHp: number;
  inputs: ItemEffectInputs;
}

interface EffectDef {
  id: string;
  itemId: string;
  itemName: string;
  name: string;
  kind: EffectKind;
  source: EffectSource;
  approx: boolean;
  defaultOn: boolean;
  stage: number;
  /** Static text for situational effects. */
  describe: string;
  /** Adds stats / extras; permanent effects return their summary. */
  apply?: (w: Work) => string | void;
  late?: 'swiftmarch' | 'rabadon';
  lateValue?: number;
  shield?: (c: ShieldContext) => ShieldRaw;
  heal?: (c: ShieldContext) => HealRaw;
  /** Multiplies the total health regen (Spirit Visage). */
  regenMult?: number;
}

const STAGE = { flat: 20, mana: 30, warmog: 40, heartsteel: 45, health: 50, retribution: 55, adBased: 60, dawncore: 70, percent: 75, late: 100 } as const;

interface Built { effects: EffectDef[]; sliders: ItemEffectSlider[] }

/** Each item id counts once. */
function dedupe(items: ReadonlyArray<Item>): Item[] {
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const it of items) if (!seen.has(it.id)) { seen.add(it.id); out.push(it); }
  return out;
}

class Sources {
  wiki = false;
  approx = false;
  /** Parsed value or the wiki fallback (flags the effect as wiki). */
  pick<T>(parsed: T | null | undefined, fallback: T): T {
    if (parsed === null || parsed === undefined) { this.wiki = true; return fallback; }
    return parsed;
  }
  /** A wiki-only constant. */
  w<T>(v: T): T { this.wiki = true; return v; }
}

function buildEffects(itemsIn: ReadonlyArray<Item>, c: EffectContext): Built {
  const effects: EffectDef[] = [];
  const sliders: ItemEffectSlider[] = [];
  const mr = <A, B>(m: A, r: B): A | B => (c.melee ? m : r);
  const level = c.level;

  const addSlider = (s: ItemEffectSlider): number => { sliders.push(s); return sliderValue(c.inputs, s); };

  for (const item of dedupe(itemsIn)) {
    const html = item.description;
    const item_ = item;
    const push = (
      s: Sources, key: string, name: string, kind: EffectKind, stage: number,
      d: { describe?: string; apply?: EffectDef['apply']; shield?: EffectDef['shield']; heal?: EffectDef['heal']; regenMult?: number; defaultOn?: boolean; late?: EffectDef['late']; lateValue?: number; approx?: boolean },
    ): void => {
      effects.push({
        id: `${item_.id}:${key}`, itemId: item_.id, itemName: item_.name, name, kind, stage,
        source: s.wiki ? 'wiki' : 'datadragon', approx: !!(d.approx || s.approx), defaultOn: d.defaultOn ?? true,
        describe: d.describe ?? '', apply: d.apply, shield: d.shield, heal: d.heal, regenMult: d.regenMult, late: d.late, lateValue: d.lateValue,
      });
    };
    const perm = (s: Sources, key: string, name: string, stage: number, apply: NonNullable<EffectDef['apply']>, approx = false): void =>
      push(s, key, name, 'permanent', stage, { apply, approx });
    const sit = (s: Sources, key: string, name: string, describe: string, apply?: EffectDef['apply'], extra: { shield?: EffectDef['shield']; heal?: EffectDef['heal']; defaultOn?: boolean; approx?: boolean; stage?: number } = {}): void =>
      push(s, key, name, 'situational', extra.stage ?? STAGE.flat, { describe, apply, shield: extra.shield, heal: extra.heal, defaultOn: extra.defaultOn, approx: extra.approx });

    // --- generic haste parsed from any item ---
    const basic = parseBasicHaste(html);
    if (basic !== null) perm(new Sources(), 'basicHaste', 'Basic ability haste', STAGE.flat, (w) => { w.add.basicAbilityHaste += basic; return `+${f1(basic)} basic ability haste`; });
    const ult = parseUltimateHaste(html);
    if (ult !== null) perm(new Sources(), 'ultHaste', 'Ultimate ability haste', STAGE.flat, (w) => { w.add.ultimateAbilityHaste += ult; return `+${f1(ult)} ultimate ability haste`; });
    const summ = parseSummonerHaste(html);
    if (summ !== null) perm(new Sources(), 'summHaste', 'Summoner spell haste', STAGE.flat, (w) => { w.add.summonerSpellHaste += summ; return `+${f1(summ)} summoner spell haste`; });

    switch (item.id) {
      // ------------------------------------------------------------- permanent
      case ITEM.doransShield: {
        const s = new Sources(); const n = s.pick(parseHealthRegen5(html), 4);
        perm(s, 'regen', 'Enduring Focus', STAGE.flat, (w) => { w.add.hpRegen += n; return `+${f1(n)} health regen / 5s`; });
        break;
      }
      case ITEM.guardiansHorn: {
        const s = new Sources(); const n = s.pick(parseHealthRegen5(html), 20);
        perm(s, 'regen', 'Recovery', STAGE.flat, (w) => { w.add.hpRegen += n; return `+${f1(n)} health regen / 5s`; });
        break;
      }
      case ITEM.doransRing: {
        const s = new Sources(); const n = s.pick(parseManaRegenPerSecond(html), 5);
        perm(s, 'regen', 'Drain', STAGE.flat, (w) => { w.add.manaRegen += n; return `+${f1(n)} mana regen / 5s`; });
        break;
      }
      case ITEM.guardiansOrb: {
        const s = new Sources(); const n = s.pick(parseManaRegen5(html), 10);
        perm(s, 'regen', 'Recovery', STAGE.flat, (w) => { w.add.manaRegen += n; return `+${f1(n)} mana regen / 5s`; });
        break;
      }
      case ITEM.sterak: {
        const s = new Sources(); const p = s.w(WIKI.sterakBaseAdPercent);
        perm(s, 'claws', 'The Claws that Catch', STAGE.health, (w) => {
          const ad = c.base.attackDamage * p; w.add.attackDamage += ad;
          return `+${f1(ad)} attack damage (${pct(p)} of base AD)`;
        });
        const s2 = new Sources(); const hp = s2.w(WIKI.sterakShieldBonusHp);
        sit(s2, 'lifeline', 'Lifeline', `shield ${pct(hp)} of bonus health`, undefined, {
          shield: (x) => ({ raw: hp * Math.max(0, x.total.hp - x.base.hp), type: 'all', scaled: true, lowHealth: true }),
        });
        break;
      }
      case ITEM.overlord: {
        const s = new Sources(); const p = s.pick(parseTyranny(html), 0.025);
        perm(s, 'tyranny', 'Tyranny', STAGE.health, (w) => {
          const ad = (w.cur().hp - c.base.hp) * p; w.add.attackDamage += ad;
          return `+${f1(ad)} attack damage (${pct(p)} of bonus health)`;
        });
        const s2 = new Sources(); const r = s2.pick(parseRetribution(html), 0.1);
        push(s2, 'retribution', 'Retribution', 'situational', STAGE.retribution, {
          describe: `+${pct(r)} of total AD from other sources (max, at low health)`,
          apply: (w) => { w.add.attackDamage += w.cur().attackDamage * r; },
        });
        break;
      }
      case ITEM.riftmaker: {
        const s = new Sources(); const p = s.pick(parseVoidInfusion(html), 0.02);
        perm(s, 'infusion', 'Void Infusion', STAGE.health, (w) => {
          const ap = (w.cur().hp - c.base.hp) * p; w.add.abilityPower += ap;
          return `+${f1(ap)} ability power (${pct(p)} of bonus health)`;
        });
        const s2 = new Sources(); const dmg = s2.pick(parseBonusDamageMax(html), 0.08); const ov = s2.w(mr(WIKI.riftmakerOmnivamp.melee, WIKI.riftmakerOmnivamp.ranged));
        sit(s2, 'corruption', 'Void Corruption', `+${pct(dmg)} damage, +${pct(ov)} omnivamp`, (w) => { w.mult('damageAmp', dmg); w.add.omnivamp += ov; });
        break;
      }
      case ITEM.endlessHunger: {
        const s = new Sources();
        const base = s.w(WIKI.endlessHungerBase); const per = s.w(mr(WIKI.endlessHungerBonusAdMelee, WIKI.endlessHungerBonusAdRanged));
        perm(s, 'famine', 'Famine', STAGE.adBased, (w) => {
          const bonusAd = Math.max(0, w.cur().attackDamage - c.base.attackDamage);
          const ah = base + per * bonusAd; w.add.abilityHaste += ah;
          return `+${f1(ah)} ability haste (${f1(base)} + ${pct(per)} of bonus AD)`;
        });
        const s2 = new Sources(); const ov = s2.w(WIKI.endlessHungerOmnivamp);
        sit(s2, 'feast', 'Feast', `+${pct(ov)} omnivamp`, (w) => { w.add.omnivamp += ov; });
        break;
      }
      case ITEM.manamune: {
        const s = new Sources(); const p = s.w(WIKI.manamuneMaxManaPercent);
        perm(s, 'awe', 'Awe', STAGE.mana, (w) => {
          const ad = w.cur().mana * p; w.add.attackDamage += ad;
          return `+${f1(ad)} attack damage (${pct(p)} of maximum mana)`;
        });
        break;
      }
      case ITEM.archangel: {
        const s = new Sources(); const p = s.pick(parseArchangelAwe(html), 0.01);
        perm(s, 'awe', 'Awe', STAGE.mana, (w) => {
          const ap = Math.max(0, w.cur().mana - c.base.mana) * p; w.add.abilityPower += ap;
          return `+${f1(ap)} ability power (${pct(p)} of bonus mana)`;
        });
        break;
      }
      case ITEM.winters: {
        const s = new Sources(); const p = s.w(WIKI.wintersBonusManaPercent);
        perm(s, 'awe', 'Awe', STAGE.mana, (w) => {
          const hp = Math.max(0, w.cur().mana - c.base.mana) * p; w.add.hp += hp;
          return `+${f1(hp)} health (${pct(p)} of bonus mana)`;
        });
        break;
      }
      case ITEM.circlet: {
        const s = new Sources(); const per = s.w(WIKI.circletHspPerBonusMana);
        perm(s, 'harmony', 'Harmony', STAGE.mana, (w) => {
          const hsp = Math.max(0, w.cur().mana - c.base.mana) * per; w.add.healShieldPower += hsp;
          return `+${pct(hsp)} heal and shield power (0.5% per 100 bonus mana)`;
        });
        break;
      }
      case ITEM.muramana: {
        const s = new Sources(); const p = s.pick(parseMuramanaAwe(html), WIKI.manamuneMaxManaPercent);
        perm(s, 'awe', 'Awe', STAGE.mana, (w) => {
          const ad = w.cur().mana * p; w.add.attackDamage += ad;
          return `+${f1(ad)} attack damage (${pct(p)} of maximum mana)`;
        });
        break;
      }
      case ITEM.seraph: {
        const s = new Sources(); const p = s.w(WIKI.seraphBonusManaPercent);
        perm(s, 'awe', 'Awe', STAGE.mana, (w) => {
          const ap = Math.max(0, w.cur().mana - c.base.mana) * p; w.add.abilityPower += ap;
          return `+${f1(ap)} ability power (${pct(p)} of bonus mana)`;
        });
        const s2 = new Sources(); const sh = s2.w(WIKI.seraphShieldMaxManaPercent);
        sit(s2, 'lifeline', 'Lifeline', `shield ${pct(sh)} of maximum mana (below 30% health)`, undefined, {
          shield: (x) => ({ raw: sh * x.total.mana, type: 'all', scaled: true, lowHealth: true }),
        });
        break;
      }
      case ITEM.fimbulwinter: {
        const s = new Sources(); const p = s.w(WIKI.wintersBonusManaPercent);
        perm(s, 'awe', 'Awe', STAGE.mana, (w) => {
          const hp = Math.max(0, w.cur().mana - c.base.mana) * p; w.add.hp += hp;
          return `+${f1(hp)} health (${pct(p)} of bonus mana)`;
        });
        const s2 = new Sources(); const { base, currentMana } = s2.w(WIKI.everlastingShield);
        sit(s2, 'everlasting', 'Everlasting', `shield ${base} + ${pct(currentMana)} of current mana (assumed full)`, undefined, {
          shield: (x) => ({ raw: base + currentMana * x.total.mana, type: 'all', scaled: true }),
        });
        const s3 = new Sources(); const crowd = s3.pick(parseEverlastingCrowdBonus(html), WIKI.everlastingCrowdBonus);
        s3.w(WIKI.everlastingShield);
        sit(s3, 'everlastingCrowd', 'Everlasting (more than one enemy nearby)', `shield increased by ${pct(crowd)}`, undefined, {
          shield: (x) => ({ raw: crowd * (base + currentMana * x.total.mana), type: 'all', scaled: true }), defaultOn: false,
        });
        break;
      }
      case ITEM.diadem: {
        const s = new Sources(); const per = s.w(WIKI.circletHspPerBonusMana);
        perm(s, 'harmony', 'Harmony', STAGE.mana, (w) => {
          const hsp = Math.max(0, w.cur().mana - c.base.mana) * per; w.add.healShieldPower += hsp;
          return `+${pct(hsp)} heal and shield power (0.5% per 100 bonus mana)`;
        });
        break;
      }
      case ITEM.warmog: {
        const s = new Sources(); const p = s.pick(parseWarmogVitality(html), 0.12);
        perm(s, 'vitality', "Warmog's Vitality", STAGE.warmog, (w) => {
          const hp = c.itemHp * p; w.add.hp += hp;
          return `+${f1(hp)} health (${pct(p)} of ${f1(c.itemHp)} health from item stats)`;
        });
        break;
      }
      case ITEM.rodOfAges: {
        const s = new Sources(); const d = parseRodOfAges(html);
        const hp = s.pick(d?.health, 10); const mana = s.pick(d?.mana, 30); const ap = s.pick(d?.ap, 3); const max = s.pick(d?.maxStacks, 10);
        const n = addSlider({ id: 'rodOfAges', label: 'Rod of Ages stacks', itemName: item.name, min: 0, max, default: 0 });
        perm(s, 'timeless', 'Timeless', STAGE.flat, (w) => {
          w.add.hp += hp * n; w.add.mana += mana * n; w.add.abilityPower += ap * n;
          return `+${f1(hp * n)} health, +${f1(mana * n)} mana, +${f1(ap * n)} ability power (${n} / ${max} stacks)`;
        });
        break;
      }
      case ITEM.heartsteel: {
        const s = new Sources(); const d = parseHeartsteel(html);
        const flat = s.pick(d?.flat, WIKI.heartsteel.flat); const pc = s.pick(d?.percent, WIKI.heartsteel.percent); const share = s.pick(d?.share, WIKI.heartsteel.share);
        const n = addSlider({ id: 'heartsteel', label: 'Heartsteel procs', itemName: item.name, min: 0, max: WIKI.maxHeartsteelProcs, default: 0 });
        perm(s, 'consumption', 'Colossal Consumption', STAGE.heartsteel, (w) => {
          let hp = w.cur().hp; const start = hp;
          for (let i = 0; i < n; i++) hp += share * (flat + pc * hp);
          w.add.hp += hp - start;
          return `+${f1(hp - start)} health (${n} procs)`;
        }, true);
        break;
      }
      case ITEM.yunTal: {
        const s = new Sources(); const cap = s.pick(parseYunTalCap(html), WIKI.yunTalCap);
        const per = s.w(mr(WIKI.yunTalPerStack.melee, WIKI.yunTalPerStack.ranged)); const max = mr(WIKI.yunTalMaxStacks.melee, WIKI.yunTalMaxStacks.ranged);
        const n = addSlider({ id: 'yunTal', label: 'Yun Tal Wildarrows crit stacks', itemName: item.name, min: 0, max, default: 0 });
        perm(s, 'lethal', 'Practice Makes Lethal', STAGE.flat, (w) => {
          const crit = Math.min(cap, per * n); w.add.critChance += crit;
          return `+${pct(crit)} crit chance (${n} / ${max} stacks, ${pct(per)} each)`;
        });
        const s2 = new Sources(); const as = s2.pick(parseFlurry(html), 0.3);
        sit(s2, 'flurry', 'Flurry', `+${pct(as)} attack speed`, (w) => { w.add.bonusAttackSpeed += as; });
        break;
      }
      case ITEM.dawncore: {
        const s = new Sources(); const d = parseDawncore(html);
        const hsp = s.pick(d?.hsp, 0.02); const ap = s.pick(d?.ap, 15); const per = s.pick(d?.per, 1);
        perm(s, 'firstLight', 'First Light', STAGE.dawncore, (w) => {
          const k = w.cur().baseManaRegenPercent / per;
          w.add.healShieldPower += hsp * k; w.add.abilityPower += ap * k;
          return `+${pct(hsp * k)} heal and shield power, +${f1(ap * k)} ability power (${pct(w.cur().baseManaRegenPercent)} bonus base mana regen)`;
        }, true);
        break;
      }
      case ITEM.swiftmarch: {
        const s = new Sources(); const p = s.pick(parseNoxianFervor(html), 0.05);
        push(s, 'fervor', 'Noxian Fervor', 'permanent', STAGE.late, { late: 'swiftmarch', lateValue: p });
        break;
      }
      case ITEM.spiritVisage: {
        const s = new Sources(); const p = s.pick(parseBoundlessVitality(html), 0.25);
        push(s, 'vitality', 'Boundless Vitality', 'permanent', STAGE.flat, {
          apply: (w) => { w.mult('incomingHealShieldAmp', p); return `heals and shields on you +${pct(p)}, health regen +${pct(p)}`; },
          regenMult: p,
        });
        break;
      }
      case ITEM.rabadon: {
        const s = new Sources(); const p = s.pick(parseMagicalOpus(html), 0.3);
        push(s, 'opus', 'Magical Opus', 'permanent', STAGE.late + 1, { late: 'rabadon', lateValue: p });
        break;
      }
      case ITEM.platedSteelcaps: {
        const s = new Sources(); const p = s.pick(parsePlating(html), 0.1);
        perm(s, 'plating', 'Plating', STAGE.flat, (w) => { w.mult('attackDamageReduction', p); return `-${pct(p)} damage from attacks`; });
        break;
      }
      case ITEM.randuin: {
        const s = new Sources(); const p = s.pick(parseResilience(html), 0.3);
        perm(s, 'resilience', 'Resilience', STAGE.flat, (w) => { w.mult('critDamageReduction', p); return `-${pct(p)} damage from critical strikes`; });
        break;
      }
      case ITEM.wardensMail: {
        const s = new Sources(); const { flat, cap } = s.w(WIKI.wardensMailRockSolid);
        perm(s, 'rockSolid', 'Rock Solid', STAGE.flat, (w) => {
          w.max('attackFlatReduction', flat); w.max('attackFlatReductionCap', cap);
          return `-${f1(flat)} damage per attack (at most ${pct(cap)} of the attack)`;
        });
        break;
      }
      // ------------------------------------------------------------- shields
      case ITEM.maw: {
        const s = new Sources(); const ov = s.pick(parseMawOmnivamp(html), WIKI.mawOmnivamp);
        const sh = s.w(mr(WIKI.mawShield.melee, WIKI.mawShield.ranged));
        sit(s, 'lifeline', 'Lifeline', `+${pct(ov)} omnivamp, magic shield ${sh.base} + ${pct(sh.ad)} bonus AD`, (w) => { w.add.omnivamp += ov; }, {
          shield: (x) => ({ raw: sh.base + sh.ad * Math.max(0, x.total.attackDamage - x.base.attackDamage), type: 'magic', scaled: true, lowHealth: true }),
        });
        break;
      }
      case ITEM.hexdrinker: {
        const s = new Sources(); const h = s.w(WIKI.hexdrinker); const k = mr(1, h.rangedMult);
        const at = (l: number): number => byLevelInterpolation(h.start, h.end, l) * k;
        sit(s, 'lifeline', 'Lifeline', `magic shield ${f1(at(1))} - ${f1(at(MAX_LEVEL))} by level`, undefined, {
          shield: (x) => ({ raw: at(x.level), type: 'magic', scaled: true, lowHealth: true }), approx: level > MAX_LEVEL,
        });
        break;
      }
      case ITEM.shieldbow: {
        const s = new Sources(); const b = s.w(WIKI.shieldbow); const k = mr(1, b.rangedMult);
        const at = (l: number): number => byLevelBreakpoints(b.level1, [{ level: b.from, perLevel: b.perLevel }], l) * k;
        sit(s, 'lifeline', 'Lifeline', `shield ${f1(at(1))} - ${f1(at(MAX_LEVEL))} by level`, undefined, {
          shield: (x) => ({ raw: at(x.level), type: 'all', scaled: true, lowHealth: true }), approx: level > MAX_LEVEL,
        });
        break;
      }
      case ITEM.bloodthirster: {
        const s = new Sources(); const b = s.w(WIKI.bloodthirster);
        const at = (l: number): number => byLevelBreakpoints(b.level1, [{ level: b.from, perLevel: b.perLevel }], l);
        sit(s, 'ichorshield', 'Ichorshield', `max shield ${f1(at(1))} - ${f1(at(MAX_LEVEL))} by level (not scaled by heal and shield power)`, undefined, {
          shield: (x) => ({ raw: at(x.level), type: 'all', scaled: false }), approx: level > MAX_LEVEL,
        });
        break;
      }
      case ITEM.eclipse: {
        const s = new Sources(); const sh = s.w(mr(WIKI.eclipse.melee, WIKI.eclipse.ranged));
        sit(s, 'moon', 'Ever Rising Moon', `shield ${sh.base} + ${pct(sh.ad)} bonus AD`, undefined, {
          shield: (x) => ({ raw: sh.base + sh.ad * Math.max(0, x.total.attackDamage - x.base.attackDamage), type: 'all', scaled: true }),
        });
        break;
      }
      case ITEM.kaenic: {
        const s = new Sources(); const p = s.w(WIKI.kaenicMaxHp);
        sit(s, 'magebane', 'Magebane', `magic shield ${pct(p)} of maximum health`, undefined, {
          shield: (x) => ({ raw: p * x.total.hp, type: 'magic', scaled: true }),
        });
        break;
      }
      case ITEM.locket: {
        const s = new Sources(); const [lo, hi] = s.pick(parseDevotion(html), [...WIKI.locket] as [number, number]);
        const at = (l: number): number => byLevelBreakpoints(lo, [{ level: WIKI.locketFromLevel, perLevel: (hi - lo) / WIKI.locketLevelSteps }], l);
        sit(s, 'devotion', 'Devotion', `shield ${f1(lo)} - ${f1(hi)} by level`, undefined, {
          shield: (x) => ({ raw: at(x.level), type: 'all', scaled: true }), approx: level > MAX_LEVEL,
        });
        break;
      }
      case ITEM.chainlaced:
      case ITEM.armoredAdvance: {
        const magic = item.id === ITEM.chainlaced;
        const s = new Sources(); const n = s.w(WIKI.noxianShield); const p = n.bonusHp;
        const at = (l: number): number => byLevelBreakpoints(n.level1, [{ level: n.from, perLevel: n.perLevel }], l);
        sit(s, 'shield', magic ? 'Noxian Persistence' : 'Noxian Endurance', `${magic ? 'magic' : 'physical'} shield ${f1(at(1))} - ${f1(at(MAX_LEVEL))} by level + ${pct(p)} bonus health`, undefined, {
          shield: (x) => ({ raw: at(x.level) + p * Math.max(0, x.total.hp - x.base.hp), type: magic ? 'magic' : 'physical', scaled: true }), approx: level > MAX_LEVEL,
        });
        break;
      }
      // ------------------------------------------------------------- situational stats
      case ITEM.protoplasm: {
        const s = new Sources(); const hp = s.w(WIKI.protoplasmHealth); const d = parseProtoplasm(html);
        const lo = hp.start; const hi = hp.end;
        const ms = s.pick(d?.moveSpeed, 0.1); const ten = s.pick(d?.tenacity, 0.25);
        const heal = s.w(WIKI.protoplasmHeal);
        sit(s, 'lifeline', 'Lifeline', `+${lo} - ${hi} health by level, +${pct(ms)} move speed, +${pct(ten)} tenacity; heal ${heal.start} - ${heal.end} by level + ${pct(heal.bonusResist)} bonus armor and magic resist`, (w) => {
          w.add.hp += byLevelInterpolation(lo, hi, level); w.add.moveSpeedPercent += ms; w.add.tenacity += ten;
        }, {
          approx: level > MAX_LEVEL,
          heal: (x) => ({
            raw: byLevelInterpolation(heal.start, heal.end, x.level) + heal.bonusResist * (Math.max(0, x.total.armor - x.base.armor) + Math.max(0, x.total.magicResist - x.base.magicResist)),
            lowHealth: true,
          }),
        });
        break;
      }
      case ITEM.deathsDance: {
        const s = new Sources(); const p = s.w(WIKI.deathsDanceDefyBonusAd);
        sit(s, 'defy', 'Defy', `heal ${pct(p)} of bonus AD over 2 seconds (takedown)`, undefined, {
          defaultOn: false,
          heal: (x) => ({ raw: p * Math.max(0, x.total.attackDamage - x.base.attackDamage) }),
        });
        break;
      }
      case ITEM.abyssalMask: {
        const s = new Sources(); const p = s.pick(parseUnmake(html), 0.12);
        sit(s, 'unmake', 'Unmake', `enemies take +${pct(p)} magic damage`, (w) => { w.mult('targetMagicDamageTaken', p); });
        break;
      }
      case ITEM.frozenHeart: {
        const s = new Sources(); const p = s.pick(parseWintersCaress(html), 0.2);
        sit(s, 'caress', "Winter's Caress", `nearby enemies' attack speed -${pct(p)}`, (w) => { w.mult('targetAttackSpeedSlow', p); });
        break;
      }
      case ITEM.actualizer: {
        const s = new Sources(); const prog = s.pick(parseActualizerProgression(html), WIKI.actualizerBasicProgression);
        const b = s.w(WIKI.actualizerBase); const per = s.w(WIKI.actualizerPerBonusMana);
        sit(s, 'mana', 'Mana Made Real', `+${pct(b)} + 0.5% per 100 bonus mana ability damage and heal / shield amplification, basic cooldowns progress ${pct(prog)} faster`, (w) => {
          const amp = b + per * Math.max(0, w.cur().mana - c.base.mana);
          w.mult('abilityDamageAmp', amp); w.mult('healShieldAmp', amp); w.mult('basicCooldownProgression', prog);
        }, { stage: STAGE.warmog });
        break;
      }
      case ITEM.blackfire: {
        const s = new Sources(); const p = s.pick(parseBlackfire(html), 0.04);
        const n = addSlider({ id: 'blackfire', label: 'Blackfire Torch burned targets', itemName: item.name, min: 1, max: 5, default: 1 });
        push(s, 'blackfire', 'Blackfire', 'situational', STAGE.percent, {
          describe: `+${pct(p)} ability power per burned target (${n})`,
          apply: (w) => { w.add.abilityPower += w.cur().abilityPower * p * n; },
        });
        break;
      }
      case ITEM.shojin: {
        const s = new Sources(); const d = parseFocusedWill(html);
        const per = s.pick(d?.perStack, 0.03); const max = s.pick(d?.maxStacks, 4);
        sit(s, 'focused', 'Focused Will', `+${pct(per * max)} ability damage (${max} stacks of ${pct(per)})`, (w) => { w.mult('abilityDamageAmp', per * max); });
        break;
      }
      case ITEM.hexplate: {
        const s = new Sources(); const as = s.w(mr(WIKI.hexplateAs.melee, WIKI.hexplateAs.ranged)); const ms = s.w(mr(WIKI.hexplateMs.melee, WIKI.hexplateMs.ranged));
        sit(s, 'overdrive', 'Overdrive', `+${pct(as)} attack speed, +${pct(ms)} move speed after the ultimate`, (w) => { w.add.bonusAttackSpeed += as; w.add.moveSpeedPercent += ms; });
        break;
      }
      case ITEM.bandlepipes: {
        const s = new Sources(); const ms = s.pick(parseFanfareMoveSpeed(html), 20); const as = s.w(mr(WIKI.bandlepipesAs.melee, WIKI.bandlepipesAs.ranged));
        sit(s, 'fanfare', 'Fanfare', `+${f1(ms)} move speed, +${pct(as)} attack speed`, (w) => { w.add.moveSpeed += ms; w.add.bonusAttackSpeed += as; });
        break;
      }
      case ITEM.terminus: {
        const s = new Sources(); const pen = s.pick(parseDarkPen(html), WIKI.terminusDarkPen); const stacks = s.w(WIKI.terminusStacks);
        const light = terminusLightPerStack(level);
        sit(s, 'juxtaposition', 'Juxtaposition', `Light: +${light * stacks} armor and magic resist (${stacks} stacks of ${light}); Dark: +${pct(pen * stacks)} armor and magic penetration (${stacks} stacks of ${pct(pen)})`, (w) => {
          w.add.armor += light * stacks; w.add.magicResist += light * stacks;
          w.add.armorPenPercent += pen * stacks; w.add.magicPenPercent += pen * stacks;
        }, { approx: level > MAX_LEVEL });
        break;
      }
      case ITEM.jaksho: {
        const s = new Sources(); const p = s.pick(parseJakSho(html), 0.3);
        push(s, 'protean', 'Voidborn Resilience', 'situational', STAGE.percent, {
          describe: `+${pct(p)} bonus armor and bonus magic resist`,
          apply: (w) => { const cur = w.cur(); w.add.armor += Math.max(0, cur.armor - c.base.armor) * p; w.add.magicResist += Math.max(0, cur.magicResist - c.base.magicResist) * p; },
        });
        break;
      }
      case ITEM.forceOfNature: {
        const s = new Sources(); const d = parseSteadfast(html); const mrs = s.pick(d?.magicResist, 70); const ms = s.pick(d?.moveSpeed, 0.06);
        sit(s, 'steadfast', 'Steadfast', `+${mrs} magic resist, +${pct(ms)} move speed`, (w) => { w.add.magicResist += mrs; w.add.moveSpeedPercent += ms; });
        break;
      }
      case ITEM.voltaic: {
        const s = new Sources(); const l = s.w(mr(WIKI.voltaicLethality.melee, WIKI.voltaicLethality.ranged));
        sit(s, 'firmament', 'Firmament', `+${l} lethality`, (w) => { w.add.lethality += l; });
        break;
      }
      case ITEM.youmuu: {
        const s = new Sources(); const haunt = s.w(mr(WIKI.youmuuHaunt.melee, WIKI.youmuuHaunt.ranged));
        sit(s, 'haunt', 'Haunt (out of combat)', `+${haunt} move speed`, (w) => { w.add.moveSpeed += haunt; });
        const s2 = new Sources(); const ws = s2.w(mr(WIKI.youmuuWraithStep.melee, WIKI.youmuuWraithStep.ranged));
        sit(s2, 'wraith', 'Wraith Step (active)', `+${pct(ws)} move speed`, (w) => { w.add.moveSpeedPercent += ws; });
        break;
      }
      case ITEM.mercurial: {
        const s = new Sources(); const ms = s.w(WIKI.mercurialMs);
        sit(s, 'quicksilver', 'Quicksilver (active)', `+${pct(ms)} move speed`, (w) => { w.add.moveSpeedPercent += ms; });
        break;
      }
      case ITEM.phage:
      case ITEM.blackCleaver: {
        const s = new Sources(); const ms = s.w(mr(WIKI.rageMs.melee, WIKI.rageMs.ranged));
        sit(s, 'rage', item.id === ITEM.phage ? 'Rage' : 'Fervor', `+${ms} move speed`, (w) => { w.add.moveSpeed += ms; });
        if (item.id === ITEM.blackCleaver) {
          const s2 = new Sources(); const d = parseCarve(html); const per = s2.pick(d?.perStack, 0.06); const max = s2.pick(d?.maxStacks, 5);
          const red = Math.round(per * max * 1e6) / 1e6;
          sit(s2, 'carve', 'Carve', `target armor -${pct(red)} (${max} stacks of ${pct(per)}, before penetration)`, (w) => { w.mult('targetArmorReduction', red); });
        }
        break;
      }
      case ITEM.trinity: {
        const s = new Sources(); const ms = s.pick(parseQuicken(html), 20);
        sit(s, 'quicken', 'Quicken', `+${f1(ms)} move speed`, (w) => { w.add.moveSpeed += ms; });
        break;
      }
      case ITEM.crimson: {
        const s = new Sources(); const ms = s.w(mr(WIKI.crimsonMs.melee, WIKI.crimsonMs.ranged));
        sit(s, 'haste', 'Noxian Haste', `+${pct(ms)} move speed`, (w) => { w.add.moveSpeedPercent += ms; });
        break;
      }
      case ITEM.guinsoo: {
        const s = new Sources(); const d = parseSeethingStrike(html); const per = s.pick(d?.perStack, 0.08); const max = s.pick(d?.maxStacks, 4);
        sit(s, 'seething', 'Seething Strike', `+${pct(per * max)} attack speed (${max} stacks of ${pct(per)})`, (w) => { w.add.bonusAttackSpeed += per * max; });
        break;
      }
      case ITEM.rapidFirecannon: {
        const s = new Sources(); const p = s.pick(parseSharpshooter(html), 0.35); const cap = s.w(WIKI.rapidFirecannonCap);
        sit(s, 'sharpshooter', 'Sharpshooter', `+${pct(p)} attack range (max +${cap})`, (w) => { w.add.attackRange += Math.min(cap, w.cur().attackRange * p); });
        break;
      }
      case ITEM.stormrazor: {
        const s = new Sources(); const ms = s.pick(parseBolt(html), 0.45);
        sit(s, 'bolt', 'Bolt', `+${pct(ms)} move speed`, (w) => { w.add.moveSpeedPercent += ms; });
        break;
      }
      case ITEM.deadMans: {
        const s = new Sources(); const ms = s.pick(parseShipwrecker(html), 20);
        sit(s, 'shipwrecker', 'Shipwrecker', `up to +${f1(ms)} move speed`, (w) => { w.add.moveSpeed += ms; });
        break;
      }
      case ITEM.flowingWater: {
        const s = new Sources(); const d = parseRapids(html); const ap = s.pick(d?.ap, 40); const ah = s.pick(d?.haste, 15);
        sit(s, 'rapids', 'Rapids', `+${f1(ap)} ability power, +${f1(ah)} ability haste`, (w) => { w.add.abilityPower += ap; w.add.abilityHaste += ah; });
        break;
      }
      case ITEM.ardent: {
        const s = new Sources(); const as = s.pick(parseSanctify(html), 0.25);
        sit(s, 'sanctify', 'Sanctify', `+${pct(as)} attack speed`, (w) => { w.add.bonusAttackSpeed += as; });
        break;
      }
      case ITEM.immortalPath: {
        const s = new Sources(); const p = s.pick(parseImmortalAbove(html), 0.04);
        sit(s, 'above', 'Now and Forever (above half health)', `+${pct(p)} damage`, (w) => { w.mult('damageAmp', p); });
        const s2 = new Sources(); const q = s2.pick(parseImmortalBelow(html), 0.12);
        sit(s2, 'below', 'Now and Forever (below half health)', `heals and shields on you +${pct(q)}`, (w) => { w.mult('incomingHealShieldAmp', q); }, { defaultOn: false });
        break;
      }
      case ITEM.hauntingGuise:
      case ITEM.liandry: {
        const s = new Sources(); const p = s.pick(parseBonusDamageMax(html), 0.06);
        sit(s, 'damage', item.id === ITEM.liandry ? 'Suffering' : 'Madness', `up to +${pct(p)} damage`, (w) => { w.mult('damageAmp', p); });
        break;
      }
      case ITEM.hexoptics: {
        const s = new Sources(); const p = s.pick(parseMagnification(html), 0.1); const r = s.pick(parseArcaneAim(html), 100);
        sit(s, 'magnification', 'Magnification, Arcane Aim', `up to +${pct(p)} attack damage, +${f1(r)} attack range`, (w) => { w.mult('attackDamageAmp', p); w.add.attackRange += r; });
        break;
      }
      case ITEM.elixirIron: {
        const s = new Sources(); const d = parseElixirIron(html); const hp = s.pick(d?.health, 300); const ten = s.pick(d?.tenacity, 0.25);
        sit(s, 'elixir', 'Elixir of Iron', `+${f1(hp)} health, +${pct(ten)} tenacity`, (w) => { w.add.hp += hp; w.add.tenacity += ten; });
        break;
      }
      case ITEM.elixirSorcery: {
        const s = new Sources(); const d = parseElixirSorcery(html); const ap = s.pick(d?.ap, 50); const reg = s.pick(d?.manaRegen, 0.15);
        sit(s, 'elixir', 'Elixir of Sorcery', `+${f1(ap)} ability power, +${pct(reg)} mana regen`, (w) => { w.add.abilityPower += ap; w.add.baseManaRegenPercent += reg; }, { approx: true });
        break;
      }
      case ITEM.elixirWrath: {
        const s = new Sources(); const ad = s.pick(parseElixirWrath(html), 30);
        sit(s, 'elixir', 'Elixir of Wrath', `+${f1(ad)} attack damage`, (w) => { w.add.attackDamage += ad; });
        break;
      }
      default: break;
    }

    // --- Manaflow slider ---
    if (MANAFLOW_ITEMS.includes(item.id)) {
      const s = new Sources(); const max = s.pick(parseManaflowMax(html), MANAFLOW_MAX_FALLBACK);
      const n = addSlider({ id: `manaflow:${item.id}`, label: `${item.name} Manaflow (max mana gained)`, itemName: item.name, min: 0, max, default: 0 });
      perm(s, 'manaflow', 'Manaflow', STAGE.flat, (w) => { w.add.mana += n; return `+${f1(n)} mana (${n} / ${max})`; });
    }
  }
  return { effects, sliders };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Permanent passive stats that depend only on the item (not on champion, level or build), for the Items page.
 * `stats` = all of them; `stacked` = the part that is "fully stacked" (Manaflow max, Rod of Ages max stacks),
 * a subset of `stats` so the UI can label it "(passive, stacked)". Same items and fallbacks as the build pipeline;
 * regen is per 5 seconds (Doran's Ring per second x 5).
 */
export function itemOnlyPassiveStats(item: Pick<Item, 'id' | 'description'>): { stats: StatBlock; stacked: StatBlock } {
  const stats = emptyStats();
  const stacked = emptyStats();
  const html = item.description;
  stats.basicAbilityHaste += parseBasicHaste(html) ?? 0;
  stats.ultimateAbilityHaste += parseUltimateHaste(html) ?? 0;
  stats.summonerSpellHaste += parseSummonerHaste(html) ?? 0;
  switch (item.id) {
    case ITEM.doransShield: stats.hpRegen += parseHealthRegen5(html) ?? 4; break;
    case ITEM.guardiansHorn: stats.hpRegen += parseHealthRegen5(html) ?? 20; break;
    case ITEM.doransRing: stats.manaRegen += parseManaRegenPerSecond(html) ?? 5; break;
    case ITEM.guardiansOrb: stats.manaRegen += parseManaRegen5(html) ?? 10; break;
    case ITEM.rodOfAges: {
      const d = parseRodOfAges(html);
      const max = d?.maxStacks ?? 10;
      stacked.hp = (d?.health ?? 10) * max;
      stacked.mana = (d?.mana ?? 30) * max;
      stacked.abilityPower = (d?.ap ?? 3) * max;
      break;
    }
    default: break;
  }
  if (MANAFLOW_ITEMS.includes(item.id)) stacked.mana += parseManaflowMax(html) ?? MANAFLOW_MAX_FALLBACK;
  for (const k of Object.keys(stacked) as (keyof StatBlock)[]) stats[k] += stacked[k];
  return { stats, stacked };
}

/**
 * Rod of Ages level-up: true when the item is in the build, its text still says "gain a level" and the Timeless slider is at max stacks.
 * The caller then raises the effective level by 1 (up to the role's level cap).
 */
export function rodOfAgesLevelUp(items: ReadonlyArray<Item>, inputs: ItemEffectInputs): boolean {
  const rod = items.find((i) => i.id === ITEM.rodOfAges);
  if (!rod || parseRodOfAgesLevelUp(rod.description) === null) return false;
  const max = parseRodOfAges(rod.description)?.maxStacks ?? 10;
  const n = sliderValue(inputs, { id: 'rodOfAges', label: '', itemName: rod.name, min: 0, max, default: 0 });
  return n >= max;
}

/** Clamps a typed number to the slider range (floored; NaN -> default). */
export function clampSlider(s: ItemEffectSlider, v: number): number {
  return Number.isFinite(v) ? clampInt(v, s.min, s.max) : s.default;
}

/** Current value of a slider from the inputs (missing or invalid = default). */
export function sliderValue(inputs: ItemEffectInputs, s: ItemEffectSlider): number {
  const v = inputs.sliders[s.id];
  return typeof v === 'number' ? clampSlider(s, v) : s.default;
}

/** True when two values differ by more than float noise. */
export function differs(a: number, b: number): boolean {
  return Math.abs(a - b) > 1e-9;
}

export const isMelee = (champion: Champion): boolean => champion.stats.base.attackRange <= MELEE_MAX_RANGE;

/** Sliders relevant for the current items and champion. */
export function itemEffectSliders(items: ReadonlyArray<Item>, champion: Champion): ItemEffectSlider[] {
  const ctx: EffectContext = { level: 11, melee: isMelee(champion), adaptive: 'ap', base: emptyStats(), itemHp: 0, inputs: emptyItemEffectInputs() };
  return buildEffects(items, ctx).sliders;
}

export interface ResolvedEffects {
  defs: EffectDef[];
  /** Is a situational effect on? */
  isOn: (d: EffectDef) => boolean;
  ctx: EffectContext;
}

export function resolveEffects(items: ReadonlyArray<Item>, ctx: EffectContext): ResolvedEffects {
  const built = buildEffects(items, ctx);
  return { defs: built.effects, isOn: (d) => d.kind === 'permanent' || (ctx.inputs.enabled[d.id] ?? d.defaultOn), ctx };
}

export interface PassResult {
  add: StatBlock;
  extras: ExtraStats;
  /** Permanent effect summaries by effect id. */
  summaries: Map<string, string>;
}

/** Runs all non-late effects in stage order on top of `pre` (base + items + runes + stacks). */
export function applyEffects(r: ResolvedEffects, pre: StatBlock, situational: boolean): PassResult {
  const add = emptyStats();
  const factors: Record<keyof ExtraStats, number> = {
    damageAmp: 1, abilityDamageAmp: 1, attackDamageAmp: 1, healShieldAmp: 1, incomingHealShieldAmp: 1, lowHealthHealShieldAmp: 1, basicCooldownProgression: 1,
    attackDamageReduction: 1, critDamageReduction: 1, attackFlatReduction: 1, attackFlatReductionCap: 1, targetArmorReduction: 1, targetMagicDamageTaken: 1, targetAttackSpeedSlow: 1,
  };
  const maxes: Record<MaxExtraKey, number> = { attackFlatReduction: 0, attackFlatReductionCap: 0 };
  const w: Work = {
    pre, add, factors, maxes,
    cur: () => addStats(pre, add),
    mult: (key, x) => { factors[key] *= 1 + x; },
    max: (key, x) => { maxes[key] = Math.max(maxes[key], x); },
  };
  const summaries = new Map<string, string>();
  const active = r.defs
    .filter((d) => d.apply && !d.late && (d.kind === 'permanent' || (situational && r.isOn(d))))
    .sort((a, b) => a.stage - b.stage);
  for (const d of active) {
    const s = d.apply!(w);
    if (d.kind === 'permanent' && typeof s === 'string') summaries.set(d.id, s);
  }
  const extras = emptyExtras();
  for (const k of EXTRA_KEYS) extras[k] = factors[k] - 1;
  for (const k of MAX_EXTRA_KEYS) extras[k] = maxes[k];
  return { add, extras, summaries };
}

/**
 * Late permanent effects: Swiftmarch (adaptive force from the final move speed), then
 * Rabadon's (total AP, last). `totalAp` is the total AP before both.
 */
export function applyLate(r: ResolvedEffects, input: { moveSpeed: number; totalAp: number }): PassResult {
  const add = emptyStats();
  const summaries = new Map<string, string>();
  let ap = input.totalAp;
  for (const d of r.defs.filter((x) => x.late).sort((a, b) => a.stage - b.stage)) {
    const v = d.lateValue ?? 0;
    if (d.late === 'swiftmarch') {
      const af = input.moveSpeed * v;
      if (r.ctx.adaptive === 'ap') { add.abilityPower += af; ap += af; summaries.set(d.id, `+${f1(af)} ability power (${pct(v)} of ${f1(input.moveSpeed)} move speed, adaptive)`); }
      else { const ad = af * ADAPTIVE_AD_PER_AP; add.attackDamage += ad; summaries.set(d.id, `+${f1(ad)} attack damage (${pct(v)} of ${f1(input.moveSpeed)} move speed, adaptive)`); }
    } else if (d.late === 'rabadon') {
      const extra = ap * v; add.abilityPower += extra; ap += extra;
      summaries.set(d.id, `+${f1(extra)} ability power (+${pct(v)} total ability power)`);
    }
  }
  return { add, extras: emptyExtras(), summaries };
}

/** Lines for the UI. Permanent summaries come from the normal pass. */
export function effectLines(r: ResolvedEffects, summaries: Map<string, string>): ItemEffectLine[] {
  return r.defs.map((d) => ({
    id: d.id, itemName: d.itemName, name: d.name, kind: d.kind,
    enabled: r.isOn(d),
    summary: d.kind === 'permanent' ? (summaries.get(d.id) ?? '') : d.describe,
    source: d.source, approx: d.approx,
  }));
}

/** Combined multiplier of all heal and shield modifiers on a self shield. */
export function shieldFinal(raw: number, hsp: number, extras: ExtraStats, scaled: boolean, lowHealth = false): number {
  if (!scaled) return raw;
  const base = raw * (1 + hsp) * (1 + extras.healShieldAmp) * (1 + extras.incomingHealShieldAmp);
  return lowHealth ? base * (1 + extras.lowHealthHealShieldAmp) : base;
}

/** Shields of enabled situational effects, computed from the situational total stats. */
export function computeShields(r: ResolvedEffects, total: StatBlock, base: StatBlock, extras: ExtraStats): ShieldLine[] {
  const out: ShieldLine[] = [];
  for (const d of r.defs) {
    if (!d.shield || d.kind !== 'situational' || !r.isOn(d)) continue;
    const s = d.shield({ total, base, level: r.ctx.level, melee: r.ctx.melee });
    out.push({ id: d.id, itemName: d.itemName, name: d.name, type: s.type, raw: s.raw, final: shieldFinal(s.raw, total.healShieldPower, extras, s.scaled, !!s.lowHealth), scaled: s.scaled, lowHealth: !!s.lowHealth && s.scaled });
  }
  return out;
}

/** Self heals of enabled situational effects, computed from the situational total stats (same scaling as self shields). */
export function computeHeals(r: ResolvedEffects, total: StatBlock, base: StatBlock, extras: ExtraStats): HealLine[] {
  const out: HealLine[] = [];
  for (const d of r.defs) {
    if (!d.heal || d.kind !== 'situational' || !r.isOn(d)) continue;
    const h = d.heal({ total, base, level: r.ctx.level, melee: r.ctx.melee });
    out.push({ id: d.id, itemName: d.itemName, name: d.name, raw: h.raw, final: shieldFinal(h.raw, total.healShieldPower, extras, true, !!h.lowHealth), lowHealth: !!h.lowHealth });
  }
  return out;
}

/** Sum of the final heal amounts. */
export function healTotal(heals: ReadonlyArray<HealLine>): number {
  return heals.reduce((a, h) => a + h.final, 0);
}

/** Product of the health regen multipliers of the items (Spirit Visage 1.25); 1 without any. */
export function hpRegenMultiplier(r: ResolvedEffects): number {
  return r.defs.reduce((a, d) => a * (1 + (d.regenMult ?? 0)), 1);
}

/** Sum of shields that absorb the given damage type. */
export function shieldTotal(shields: ReadonlyArray<ShieldLine>, damage: 'physical' | 'magic'): number {
  return shields.filter((s) => s.type === 'all' || s.type === damage).reduce((a, s) => a + s.final, 0);
}

/** 1 - 100 / (100 + haste) / (1 + progression): fraction of cooldown removed. */
export function cooldownReduction(haste: number, progression = 0): number {
  return 1 - 100 / (100 + Math.max(-99, haste)) / (1 + progression);
}
