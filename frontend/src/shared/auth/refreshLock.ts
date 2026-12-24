export type RefreshOutcome = {
  ok: boolean;
  status?: number;
  expiresInSeconds?: number;
  skipped?: boolean;
};

const RECENT_REFRESH_WINDOW_MS = 10_000;
const LOCK_TTL_MS = 15_000;

function lastRefreshKey(scope: string) {
  return `shiyuan:last-refresh:${scope}`;
}

function lockKey(scope: string) {
  return `shiyuan:refresh-lock:${scope}`;
}

export function isDefinitiveAuthFailure(result: RefreshOutcome) {
  return !result.ok && (result.status === 401 || result.status === 403);
}

export function clearRefreshState(scope: string) {
  try {
    window.localStorage.removeItem(lastRefreshKey(scope));
    window.localStorage.removeItem(lockKey(scope));
  } catch {
    // Ignore restricted storage.
  }
}

function readRecentRefresh(scope: string): RefreshOutcome | null {
  try {
    const raw = window.localStorage.getItem(lastRefreshKey(scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; expiresInSeconds?: number };
    if (!parsed.at || Date.now() - parsed.at > RECENT_REFRESH_WINDOW_MS) return null;
    return { ok: true, skipped: true, expiresInSeconds: parsed.expiresInSeconds };
  } catch {
    return null;
  }
}

function markRefreshSuccess(scope: string, expiresInSeconds?: number) {
  try {
    window.localStorage.setItem(lastRefreshKey(scope), JSON.stringify({
      at: Date.now(),
      expiresInSeconds,
    }));
  } catch {
    // Ignore restricted storage.
  }
}

type StoredLock = { token: string; expiresAt: number };

function readLock(scope: string): StoredLock | null {
  try {
    const raw = window.localStorage.getItem(lockKey(scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredLock;
    return parsed?.token ? parsed : null;
  } catch {
    return null;
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

async function withLocalStorageLock(
  scope: string,
  refresh: () => Promise<RefreshOutcome>,
): Promise<RefreshOutcome> {
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + LOCK_TTL_MS;

  while (Date.now() < deadline) {
    const recent = readRecentRefresh(scope);
    if (recent) return recent;

    const current = readLock(scope);
    if (!current || current.expiresAt < Date.now()) {
      try {
        window.localStorage.setItem(lockKey(scope), JSON.stringify({
          token,
          expiresAt: Date.now() + LOCK_TTL_MS,
        }));
      } catch {
        return refresh();
      }

      if (readLock(scope)?.token === token) {
        try {
          const result = await refresh();
          if (result.ok) markRefreshSuccess(scope, result.expiresInSeconds);
          return result;
        } finally {
          if (readLock(scope)?.token === token) {
            try {
              window.localStorage.removeItem(lockKey(scope));
            } catch {
              // Ignore restricted storage.
            }
          }
        }
      }
    }

    await sleep(100);
  }

  return refresh();
}

/**
 * Serializes token refreshes across tabs. The first tab performs the refresh;
 * other tabs wait and reuse the fresh cookie instead of rotating the refresh
 * token concurrently.
 */
export async function runWithRefreshLock(
  scope: string,
  refresh: () => Promise<RefreshOutcome>,
): Promise<RefreshOutcome> {
  const recent = readRecentRefresh(scope);
  if (recent) return recent;

  const locks = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { locks?: LockManager }).locks
    : undefined;

  if (locks?.request) {
    try {
      return await locks.request(`shiyuan:refresh:${scope}`, async () => {
        const afterWait = readRecentRefresh(scope);
        if (afterWait) return afterWait;
        const result = await refresh();
        if (result.ok) markRefreshSuccess(scope, result.expiresInSeconds);
        return result;
      });
    } catch {
      // Fall back to the localStorage lock below.
    }
  }

  return withLocalStorageLock(scope, refresh);
}
