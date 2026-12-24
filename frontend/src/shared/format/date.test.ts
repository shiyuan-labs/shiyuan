import { describe, expect, it } from 'vitest';
import { formatDateTime } from './date';

describe('formatDateTime', () => {
  it('formats timestamps as yyyy/MM/dd HH:mm:ss', () => {
    expect(formatDateTime(new Date(2026, 9, 28, 5, 45, 28))).toBe('2026/10/28 05:45:28');
  });

  it('keeps wall-clock values from the API without an offset', () => {
    expect(formatDateTime('2026-10-28T05:45:28.1595781')).toBe('2026/10/28 05:45:28');
  });

  it('uses the fallback for empty or invalid values', () => {
    expect(formatDateTime(undefined)).toBe('—');
    expect(formatDateTime('')).toBe('—');
    expect(formatDateTime('not-a-date')).toBe('—');
    expect(formatDateTime(undefined, '近期发布')).toBe('近期发布');
  });
});
