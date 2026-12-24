/**
 * Admin task notices are stored with an absolute link when created. Only
 * same-origin paths, or legacy admin paths on a previously configured origin,
 * are safe navigation targets. External and executable schemes are rejected.
 */
export function adminTaskPath(linkUrl?: string): string | undefined {
  if (!linkUrl) return undefined;

  try {
    const url = new URL(linkUrl, window.location.origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;

    const isAdminPath = /^\/admin(?:\/|$)/.test(url.pathname);
    if (isAdminPath || url.origin === window.location.origin) {
      return `${url.pathname}${url.search}${url.hash}`;
    }
  } catch {
    return undefined;
  }

  return undefined;
}
