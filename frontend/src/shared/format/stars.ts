const starNumber = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
});

/** 1,990 — tabular display value without the unit. */
export function formatStarAmount(amount?: number | null): string {
  if (typeof amount !== 'number' || Number.isNaN(amount)) {
    return '—';
  }
  return starNumber.format(amount);
}

/** 1,990 星币 — plain-text price. */
export function formatPriceText(amount?: number | null): string {
  if (typeof amount !== 'number' || Number.isNaN(amount)) {
    return '价格待定';
  }
  return `${formatStarAmount(amount)} 星币`;
}

/**
 * Kept as the shared price formatter for the migration.
 * New code should prefer formatPriceText / the <Price /> component.
 */
export function formatPriceAsStars(amount?: number | null): string {
  return formatPriceText(amount);
}

export function formatStarBalance(balance?: number): string {
  if (typeof balance !== 'number') {
    return '余额暂不可用';
  }
  return `${formatStarAmount(balance)} 星币`;
}
