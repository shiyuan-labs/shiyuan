export const USER_SESSION_CHANGED_EVENT = 'shiyuan:user-session-changed';
export const USER_SESSION_EXPIRED_EVENT = 'shiyuan:user-session-expired';
export const USER_SESSION_REFRESHED_EVENT = 'shiyuan:user-session-refreshed';

const ACCESS_EXPIRES_KEY = 'shiyuan_user_access_expires_at';
const EXPIRED_FLAG_KEY = 'shiyuan_user_session_expired';

export function saveAccessExpiry(expiresInSeconds?: number) {
  if (!expiresInSeconds || expiresInSeconds <= 0) return;
  try {
    window.localStorage.setItem(ACCESS_EXPIRES_KEY, String(Date.now() + expiresInSeconds * 1000));
  } catch {
    // Ignore restricted storage.
  }
}

export function readAccessExpiry(): number | null {
  try {
    const raw = window.localStorage.getItem(ACCESS_EXPIRES_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function clearAccessExpiry() {
  try {
    window.localStorage.removeItem(ACCESS_EXPIRES_KEY);
  } catch {
    // Ignore restricted storage.
  }
}

export function clearSessionExpiredFlag() {
  try {
    window.sessionStorage.removeItem(EXPIRED_FLAG_KEY);
  } catch {
    // Ignore restricted storage.
  }
}

export function notifySessionRefreshed(expiresInSeconds?: number) {
  saveAccessExpiry(expiresInSeconds);
  window.dispatchEvent(new CustomEvent(USER_SESSION_REFRESHED_EVENT, {
    detail: { expiresInSeconds },
  }));
}

export function notifySessionExpired() {
  try {
    if (window.sessionStorage.getItem(EXPIRED_FLAG_KEY)) return;
    window.sessionStorage.setItem(EXPIRED_FLAG_KEY, '1');
  } catch {
    // If sessionStorage is unavailable, still emit once per call.
  }
  window.dispatchEvent(new Event(USER_SESSION_EXPIRED_EVENT));
}
