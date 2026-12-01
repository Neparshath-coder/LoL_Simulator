import type { StatBlock } from '../types';

type Rule = { flat?: keyof StatBlock; percent?: keyof StatBlock };

/** Lower-case stat name in the <stats> block -> StatBlock key (flat and/or percent form). */
const NAME_MAP: Record<string, Rule> = {
  'attack damage': { flat: 'attackDamage' },
  'ability power': { flat: 'abilityPower' },
  health: { flat: 'hp' },
  mana: { flat: 'mana' },
  armor: { flat: 'armor' },
  'magic resist': { flat: 'magicResist' },
  'attack speed': { percent: 'bonusAttackSpeed' },
  'critical strike chance': { percent: 'critChance' },
  'critical strike damage': { percent: 'critDamage' },
  'life steal': { percent: 'lifeSteal' },
  omnivamp: { percent: 'omnivamp' },
  'ability haste': { flat: 'abilityHaste' },
  lethality: { flat: 'lethality' },
  'armor penetration': { percent: 'armorPenPercent' },
  'magic penetration': { flat: 'magicPenFlat', percent: 'magicPenPercent' },
  'heal and shield power': { percent: 'healShieldPower' },
  tenacity: { percent: 'tenacity' },
  'move speed': { flat: 'moveSpeed', percent: 'moveSpeedPercent' },
  'base health regen': { percent: 'baseHpRegenPercent' },
  'base mana regen': { percent: 'baseManaRegenPercent' },
  'health regen per 5 seconds': { flat: 'hpRegen' },
  'mana regen per 5 seconds': { flat: 'manaRegen' },
  'gold per 10 seconds': { flat: 'goldPer10' },
};

const LINE = /^([+-]?\d+(?:\.\d+)?)\s*(%?)\s+(.+)$/;

/**
 * Parses the `<stats>...</stats>` block of a Data Dragon item description.
 * Percent values are returned as fractions ("25%" -> 0.25). Unknown stat names
 * are ignored. Only the stats block is read, never passive/active text.
 */
export function parseDescriptionStats(description: string): Partial<StatBlock> {
  const out: Partial<StatBlock> = {};
  const block = /<stats>([\s\S]*?)<\/stats>/i.exec(description);
  if (!block) return out;
  for (const rawLine of block[1].split(/<br\s*\/?>/i)) {
    const text = rawLine.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    const m = LINE.exec(text);
    if (!m) continue;
    const value = Number(m[1]);
    const isPercent = m[2] === '%';
    const rule = NAME_MAP[m[3].trim().toLowerCase()];
    if (!rule || !Number.isFinite(value)) continue;
    if (isPercent && rule.percent) {
      out[rule.percent] = (out[rule.percent] ?? 0) + value / 100;
    } else if (!isPercent && rule.flat) {
      out[rule.flat] = (out[rule.flat] ?? 0) + value;
    }
  }
  return out;
}

/** Data Dragon `stats` object key -> StatBlock key (percent fields already fractions). */
export const DD_STAT_MAP: Record<string, keyof StatBlock> = {
  FlatHPPoolMod: 'hp',
  FlatMPPoolMod: 'mana',
  FlatArmorMod: 'armor',
  FlatSpellBlockMod: 'magicResist',
  FlatPhysicalDamageMod: 'attackDamage',
  FlatMagicDamageMod: 'abilityPower',
  PercentAttackSpeedMod: 'bonusAttackSpeed',
  FlatMovementSpeedMod: 'moveSpeed',
  PercentMovementSpeedMod: 'moveSpeedPercent',
  FlatCritChanceMod: 'critChance',
  PercentLifeStealMod: 'lifeSteal',
};

/** Converts a Data Dragon `stats` object into a partial StatBlock (unknown keys ignored). */
export function parseDataDragonStats(stats: Record<string, number> | undefined): Partial<StatBlock> {
  const out: Partial<StatBlock> = {};
  if (!stats) return out;
  for (const [ddKey, value] of Object.entries(stats)) {
    const key = DD_STAT_MAP[ddKey];
    if (key && typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

/**
 * Merge: description-derived stats fill gaps only; values from the Data Dragon
 * `stats` object win when both define the same key.
 */
export function mergeItemStats(
  fromStatsObject: Partial<StatBlock>,
  fromDescription: Partial<StatBlock>,
  empty: StatBlock,
): StatBlock {
  return { ...empty, ...fromDescription, ...fromStatsObject };
}
