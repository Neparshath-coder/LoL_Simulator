import type { StatColorKind } from '../engine/runeText';
import type { StatKey } from '../types';

/** How a stat is shown. 'pct' stats are stored as fractions and shown x100 with a % sign. */
export type StatFormat = 'int' | 'dec1' | 'dec2' | 'pct' | 'mult';

export interface StatRow {
  key: StatKey;
  label: string;
  format: StatFormat;
}

export const STAT_ROWS: StatRow[] = [
  { key: 'hp', label: 'Health', format: 'int' },
  { key: 'hpRegen', label: 'Health regen / 5s', format: 'dec1' },
  { key: 'baseHpRegenPercent', label: 'Base health regen bonus', format: 'pct' },
  { key: 'mana', label: 'Mana', format: 'int' },
  { key: 'manaRegen', label: 'Mana regen / 5s', format: 'dec1' },
  { key: 'baseManaRegenPercent', label: 'Base mana regen bonus', format: 'pct' },
  { key: 'armor', label: 'Armor', format: 'dec1' },
  { key: 'magicResist', label: 'Magic resist', format: 'dec1' },
  { key: 'attackDamage', label: 'Attack damage', format: 'dec1' },
  { key: 'abilityPower', label: 'Ability power', format: 'int' },
  { key: 'bonusAttackSpeed', label: 'Bonus attack speed', format: 'pct' },
  { key: 'critChance', label: 'Crit chance', format: 'pct' },
  { key: 'critDamage', label: 'Crit damage', format: 'pct' },
  { key: 'abilityHaste', label: 'Ability haste', format: 'int' },
  { key: 'basicAbilityHaste', label: 'Basic ability haste', format: 'int' },
  { key: 'ultimateAbilityHaste', label: 'Ultimate ability haste', format: 'int' },
  { key: 'summonerSpellHaste', label: 'Summoner spell haste', format: 'int' },
  { key: 'moveSpeed', label: 'Move speed', format: 'int' },
  { key: 'moveSpeedPercent', label: 'Move speed %', format: 'pct' },
  { key: 'attackRange', label: 'Attack range', format: 'int' },
  { key: 'lethality', label: 'Lethality', format: 'int' },
  { key: 'armorPenPercent', label: 'Armor penetration %', format: 'pct' },
  { key: 'magicPenFlat', label: 'Magic penetration (flat)', format: 'int' },
  { key: 'magicPenPercent', label: 'Magic penetration %', format: 'pct' },
  { key: 'lifeSteal', label: 'Life steal', format: 'pct' },
  { key: 'omnivamp', label: 'Omnivamp', format: 'pct' },
  { key: 'healShieldPower', label: 'Heal and shield power', format: 'pct' },
  { key: 'tenacity', label: 'Tenacity', format: 'pct' },
  { key: 'goldPer10', label: 'Gold per 10s', format: 'int' },
];

export function formatValue(v: number, format: StatFormat): string {
  switch (format) {
    case 'int': return Math.round(v).toLocaleString('en-US');
    case 'dec1': return v.toFixed(1);
    case 'dec2': return v.toFixed(2);
    case 'pct':
    case 'mult': return `${String(Number((v * 100).toFixed(1)))}%`;
  }
}

export function formatNumber(v: number, digits = 0): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Colour kind of each stat's label (see features/stat-colors.md). null = no colour. */
export const STAT_COLOR: Record<StatKey, StatColorKind | null> = {
  hp: 'health',
  mana: 'mana',
  hpRegen: 'health',
  manaRegen: 'mana',
  baseHpRegenPercent: 'health',
  baseManaRegenPercent: 'mana',
  armor: 'armor',
  magicResist: 'mr',
  attackDamage: 'ad',
  abilityPower: 'ap',
  bonusAttackSpeed: 'as',
  moveSpeed: 'ms',
  moveSpeedPercent: 'ms',
  attackRange: null,
  critChance: 'crit',
  critDamage: 'crit',
  lifeSteal: 'heal',
  omnivamp: 'heal',
  abilityHaste: 'haste',
  basicAbilityHaste: 'haste',
  ultimateAbilityHaste: 'haste',
  summonerSpellHaste: 'haste',
  lethality: 'ad',
  armorPenPercent: 'ad',
  magicPenFlat: 'ap',
  magicPenPercent: 'ap',
  healShieldPower: 'heal',
  tenacity: 'status',
  goldPer10: 'gold',
};

/** CSS class for a stat colour kind ('' when none). Kinds come from a fixed union, never from input text. */
export function statClass(kind: StatColorKind | null | undefined): string {
  return kind ? `stat-${kind}` : '';
}
