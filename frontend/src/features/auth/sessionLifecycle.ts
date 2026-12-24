import { ensureUserSessionRefreshed } from '../../shared/api/http';
import { isDefinitiveAuthFailure } from '../../shared/auth/refreshLock';
import {
  readAccessExpiry,
  USER_SESSION_CHANGED_EVENT,
  USER_SESSION_EXPIRED_EVENT,
  USER_SESSION_REFRESHED_EVENT,
} from '../../shared/auth/sessionEvents';
import { getUserSession } from './authStore';

const REFRESH_LEAD_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 60 * 1000;
const DEFAULT_CHECK_DELAY_MS = 20 * 60 * 1000;

export function startUserSessionLifecycle() {
  let timer: number | null = null;
  let stopped = false;

  function clearTimer() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function schedule() {
    clearTimer();
    if (stopped || !getUserSession()) return;

    const expiresAt = readAccessExpiry();
    const delay = expiresAt
      ? Math.max(30_000, expiresAt - Date.now() - REFRESH_LEAD_MS + Math.random() * 30_000)
      : DEFAULT_CHECK_DELAY_MS;

    timer = window.setTimeout(() => {
      void refreshIfNeeded();
    }, delay);
  }

  async function refreshIfNeeded(force = false) {
    if (stopped || !getUserSession()) return;
    if (document.visibilityState === 'hidden' && !force) {
      timer = window.setTimeout(() => {
        void refreshIfNeeded();
      }, RETRY_DELAY_MS);
      return;
    }

    const result = await ensureUserSessionRefreshed();
    if (stopped) return;

    if (result.ok) {
      schedule();
      return;
    }
    if (isDefinitiveAuthFailure(result)) {
      clearTimer();
      return;
    }

    timer = window.setTimeout(() => {
      void refreshIfNeeded(true);
    }, RETRY_DELAY_MS);
  }

  function handleVisibilityChange() {
    if (document.visibilityState !== 'visible') return;
    const expiresAt = readAccessExpiry();
    if (!expiresAt || expiresAt - Date.now() <= REFRESH_LEAD_MS) {
      void refreshIfNeeded(true);
    } else {
      schedule();
    }
  }

  function handleSessionChanged() {
    schedule();
  }

  function handleExpired() {
    clearTimer();
  }

  window.addEventListener(USER_SESSION_CHANGED_EVENT, handleSessionChanged);
  window.addEventListener(USER_SESSION_REFRESHED_EVENT, handleSessionChanged);
  window.addEventListener(USER_SESSION_EXPIRED_EVENT, handleExpired);
  window.addEventListener('storage', handleSessionChanged);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  schedule();

  return () => {
    stopped = true;
    clearTimer();
    window.removeEventListener(USER_SESSION_CHANGED_EVENT, handleSessionChanged);
    window.removeEventListener(USER_SESSION_REFRESHED_EVENT, handleSessionChanged);
    window.removeEventListener(USER_SESSION_EXPIRED_EVENT, handleExpired);
    window.removeEventListener('storage', handleSessionChanged);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}
