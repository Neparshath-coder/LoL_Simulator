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
