/**
 * Move speed soft caps, applied after the percent bonus:
 * raw <= 415 -> raw; 415..490 -> 415 + (raw-415)*0.8; > 490 -> 475 + (raw-490)*0.5.
 */
export function applyMoveSpeedSoftCap(raw: number): number {
  if (raw <= 415) return raw;
  if (raw <= 490) return 415 + (raw - 415) * 0.8;
  return 475 + (raw - 490) * 0.5;
}

/** Inverse of `applyMoveSpeedSoftCap`: the raw move speed that gives this capped value. */
export function removeMoveSpeedSoftCap(capped: number): number {
  if (capped <= 415) return capped;
  if (capped <= 475) return 415 + (capped - 415) / 0.8;
  return 490 + (capped - 475) / 0.5;
}

/**
 * Move speed before the soft caps: (base + flat bonus) * (1 + percent bonus).
 * `bonusEffectiveness` (Celerity: 0.07) makes all bonus move speed (flat and percent) that much more effective; base move speed is not a bonus.
 */
export function moveSpeedBeforeCaps(base: number, bonusFlat: number, bonusPercent: number, bonusEffectiveness = 0): number {
  const m = 1 + bonusEffectiveness;
  return (base + bonusFlat * m) * (1 + bonusPercent * m);
}
