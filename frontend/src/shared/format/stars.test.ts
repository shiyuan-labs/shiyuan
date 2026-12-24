import { describe, expect, it } from 'vitest';
import { formatPriceAsStars, formatPriceText, formatStarAmount, formatStarBalance } from './stars';

describe('star formatting', () => {
  it('formats star amounts with thousands separators and two decimals at most', () => {
    expect(formatStarAmount(390)).toBe('390');
    expect(formatStarAmount(1990)).toBe('1,990');
    expect(formatStarAmount(199.5)).toBe('199.5');
    expect(formatStarAmount(384.33)).toBe('384.33');
    expect(formatStarAmount(0)).toBe('0');
    expect(formatStarAmount(null)).toBe('—');
    expect(formatStarAmount(undefined)).toBe('—');
  });

  it('formats prices with the star unit and no emoji', () => {
    expect(formatPriceAsStars(390)).toBe('390 星币');
    expect(formatPriceText(1990)).toBe('1,990 星币');
    expect(formatPriceAsStars(0)).toBe('0 星币');
  });

  it('does not turn a missing price into a free price', () => {
    expect(formatPriceAsStars(null)).toBe('价格待定');
    expect(formatPriceAsStars(undefined)).toBe('价格待定');
  });

  it('formats a star balance with the unit', () => {
    expect(formatStarBalance(5000)).toBe('5,000 星币');
    expect(formatStarBalance(0)).toBe('0 星币');
    expect(formatStarBalance(undefined)).toBe('余额暂不可用');
  });
});
