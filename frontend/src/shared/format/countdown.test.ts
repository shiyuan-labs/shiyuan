import { describe, expect, it } from 'vitest';
import { formatCountdown, getRemainingSeconds } from './countdown';

describe('countdown helpers', () => {
  it('formats minutes and seconds', () => {
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(59)).toBe('00:59');
    expect(formatCountdown(90)).toBe('01:30');
  });

  it('formats hours when needed', () => {
    expect(formatCountdown(3661)).toBe('1:01:01');
  });

  it('computes remaining seconds and clamps expired deadlines', () => {
    const now = Date.parse('2026-10-31T10:00:00Z');
    expect(getRemainingSeconds('2026-10-31T10:01:30Z', now)).toBe(90);
    expect(getRemainingSeconds('2026-10-31T09:59:00Z', now)).toBe(0);
    expect(getRemainingSeconds(null, now)).toBeNull();
    expect(getRemainingSeconds('not-a-date', now)).toBeNull();
  });
});
