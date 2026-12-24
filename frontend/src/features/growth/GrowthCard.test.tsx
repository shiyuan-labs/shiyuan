import { describe, expect, it } from 'vitest';
import { formatExperience } from './GrowthCard';

describe('formatExperience', () => {
  it('keeps at most three decimals and trims trailing zeros', () => {
    expect(formatExperience(12.3456789)).toBe('12.346');
    expect(formatExperience(12.3)).toBe('12.3');
    expect(formatExperience(12)).toBe('12');
    expect(formatExperience(Number.NaN)).toBe('0');
  });
});
