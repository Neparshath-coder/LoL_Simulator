import type { StatBlock, StatKey } from '../types';

export const STAT_KEYS: StatKey[] = [
  'hp', 'mana', 'hpRegen', 'manaRegen', 'baseHpRegenPercent', 'baseManaRegenPercent',
  'armor', 'magicResist', 'attackDamage', 'abilityPower', 'bonusAttackSpeed',
  'moveSpeed', 'moveSpeedPercent', 'attackRange', 'critChance', 'critDamage',
  'lifeSteal', 'omnivamp', 'abilityHaste', 'basicAbilityHaste', 'ultimateAbilityHaste', 'summonerSpellHaste', 'lethality', 'armorPenPercent',
  'magicPenFlat', 'magicPenPercent', 'healShieldPower', 'tenacity', 'goldPer10',
];

export function emptyStats(): StatBlock {
  const block = {} as StatBlock;
  for (const k of STAT_KEYS) block[k] = 0;
  return block;
}

export function addStats(a: StatBlock, b: Partial<StatBlock>): StatBlock {
  const out = { ...a };
  for (const k of STAT_KEYS) out[k] = a[k] + (b[k] ?? 0);
  return out;
}
