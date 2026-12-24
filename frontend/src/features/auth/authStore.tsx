import { env } from '../../shared/config/env';
import { clearRefreshState } from '../../shared/auth/refreshLock';
import {
  clearAccessExpiry,
  clearSessionExpiredFlag,
  saveAccessExpiry,
  USER_SESSION_CHANGED_EVENT,
} from '../../shared/auth/sessionEvents';

export { USER_SESSION_CHANGED_EVENT };

export const USER_TOKEN_STORAGE_KEY = 'shiyuan_user_token';
export const USER_SESSION_STORAGE_KEY = 'shiyuan_user_session';
export const NOTICE_REFRESH_EVENT = 'shiyuan:notice-refresh';

export type UserSessionUser = {
  id: number;
  role: string;
  name: string;
  avatarUrl?: string;
  avatarFrameKey?: string;
  level?: number;
  isVip?: boolean;
  menuPermissions?: string[];
};

export type UserSession = {
  token?: string;
  expiresInSeconds?: number;
  user: UserSessionUser;
};

export function notifyUserSessionChanged() {
  window.dispatchEvent(new Event(USER_SESSION_CHANGED_EVENT));
}

function sanitizeUserSessionUser(user: UserSessionUser): UserSessionUser {
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    avatarUrl: user.avatarUrl,
    avatarFrameKey: user.avatarFrameKey,
    level: user.level,
    isVip: user.isVip,
    menuPermissions: user.menuPermissions,
  };
}

function isUserSessionUser(value: unknown): value is UserSessionUser {
  const avatarUrl = (value as UserSessionUser | null)?.avatarUrl;
  return (
    typeof value === 'object'
    && value !== null
    && typeof (value as UserSessionUser).id === 'number'
    && typeof (value as UserSessionUser).role === 'string'
    && typeof (value as UserSessionUser).name === 'string'
    && (avatarUrl === undefined || typeof avatarUrl === 'string')
  );
}

export function saveUserSession(session: UserSession) {
  clearSessionExpiredFlag();
  if (session.expiresInSeconds) {
    saveAccessExpiry(session.expiresInSeconds);
  } else {
    clearAccessExpiry();
  }

  try {
    // New sessions rely on the HttpOnly auth cookie. Keep only the
    // non-sensitive profile snapshot so the UI can render immediately.
    window.localStorage.removeItem(USER_TOKEN_STORAGE_KEY);
    window.localStorage.setItem(USER_SESSION_STORAGE_KEY, JSON.stringify(sanitizeUserSessionUser(session.user)));
  } catch {
    // localStorage may be unavailable in private mode or restricted WebViews.
  }

  notifyUserSessionChanged();
}

export function getUserSession(): UserSession | null {
  try {
    // Legacy sessions may still carry a token until the first API response
    // finishes the cookie migration.
    const token = window.localStorage.getItem(USER_TOKEN_STORAGE_KEY) ?? '';
    const rawUser = window.localStorage.getItem(USER_SESSION_STORAGE_KEY);

    if (!rawUser) {
      return null;
    }

    const user = JSON.parse(rawUser) as unknown;

    if (!isUserSessionUser(user)) {
      clearUserSession();
      return null;
    }

    const safeUser = sanitizeUserSessionUser(user);
    window.localStorage.setItem(USER_SESSION_STORAGE_KEY, JSON.stringify(safeUser));
    return { token, user: safeUser };
  } catch {
    return null;
  }
}

export function clearUserSession() {
  try {
    window.localStorage.removeItem(USER_TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(USER_SESSION_STORAGE_KEY);
  } catch {
    // localStorage may be unavailable in private mode or restricted WebViews.
  }

  clearAccessExpiry();
  clearRefreshState('user');
  clearSessionExpiredFlag();

  if (typeof fetch === 'function') {
    void fetch(`${env.apiBaseUrl.replace(/\/+$/, '')}/auth/logout?scope=user`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => undefined);
  }

  notifyUserSessionChanged();
}

export function hasUserSession() {
  return getUserSession() !== null;
}
