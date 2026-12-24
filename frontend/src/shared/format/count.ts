const countFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });

function trimDecimal(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** Compact public counters: 9,827 → 9.8k, 11,907 → 1.2w. */
export function formatCompactCount(value?: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }

  const normalized = Math.max(0, Math.trunc(value));
  if (normalized >= 10000) {
    return `${trimDecimal(normalized / 10000)}w`;
  }
  if (normalized >= 1000) {
    return `${trimDecimal(normalized / 1000)}k`;
  }
  return countFormat.format(normalized);
}
