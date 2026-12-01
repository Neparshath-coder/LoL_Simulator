import { describe, expect, it } from 'vitest';
import { applyMoveSpeedSoftCap } from './moveSpeed';

describe('applyMoveSpeedSoftCap', () => {
  it('leaves values up to 415 unchanged', () => {
    expect(applyMoveSpeedSoftCap(300)).toBe(300);
    expect(applyMoveSpeedSoftCap(415)).toBe(415);
  });
  it('applies 0.8 between 415 and 490', () => {
    expect(applyMoveSpeedSoftCap(450)).toBeCloseTo(415 + 35 * 0.8);
    expect(applyMoveSpeedSoftCap(490)).toBeCloseTo(475);
  });
  it('applies 0.5 above 490', () => {
    expect(applyMoveSpeedSoftCap(590)).toBeCloseTo(525);
  });
});
