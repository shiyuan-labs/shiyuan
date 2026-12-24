import { describe, expect, it } from 'vitest';
import { formatCompactCount } from './count';

describe('formatCompactCount', () => {
  it('formats view counts with k and w units', () => {
    expect(formatCompactCount(999)).toBe('999');
    expect(formatCompactCount(1000)).toBe('1k');
    expect(formatCompactCount(1500)).toBe('1.5k');
    expect(formatCompactCount(9827)).toBe('9.8k');
    expect(formatCompactCount(10000)).toBe('1w');
    expect(formatCompactCount(11907)).toBe('1.2w');
    expect(formatCompactCount(null)).toBe('—');
  });
});
