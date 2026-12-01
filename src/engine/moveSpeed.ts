/**
 * Move speed soft caps, applied after the percent bonus:
 * raw <= 415 -> raw; 415..490 -> 415 + (raw-415)*0.8; > 490 -> 475 + (raw-490)*0.5.
 */
export function applyMoveSpeedSoftCap(raw: number): number {
  if (raw <= 415) return raw;
  if (raw <= 490) return 415 + (raw - 415) * 0.8;
  return 475 + (raw - 490) * 0.5;
}
