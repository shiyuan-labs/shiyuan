const pad = (value: number) => String(value).padStart(2, '0');

/**
 * Format an API timestamp as `yyyy/MM/dd HH:mm:ss`.
 * Values without an explicit offset stay in their stored wall-clock time;
 * values with `Z` or an offset are converted to the viewer's local time.
 */
export function formatDateTime(value?: string | Date | null, fallback = '—'): string {
  if (!value) return fallback;

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;

  return [
    `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  ].join(' ');
}

/** Format an API timestamp as `yyyy/MM/dd`. */
export function formatDate(value?: string | Date | null, fallback = '—'): string {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`;
}
