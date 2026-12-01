import { describe, expect, it } from 'vitest';
import { formatValue } from './statMeta';

describe('formatValue', () => {
  it('hides floating point noise for percents', () => {
    expect(formatValue(0.07, 'pct')).toBe('7%');
    expect(formatValue(0.1 + 0.2, 'pct')).toBe('30%');
    expect(formatValue(0.125, 'pct')).toBe('12.5%');
  });
  it('formats ints', () => expect(formatValue(1234.4, 'int')).toBe('1,234'));
});
