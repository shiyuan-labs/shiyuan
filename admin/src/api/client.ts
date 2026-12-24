import type { AdminSession } from './types';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';
const SESSION_KEY = 'shiyuan_admin_session';
export const ADMIN_SESSION_CHANGED_EVENT = 'src-admin:session-changed';
const LAST_REFRESH_KEY = 'shiyuan_admin_last_refresh';
const REFRESH_LOCK_KEY = 'shiyuan_admin_refresh_lock';
const LOGOUT_AT_KEY = 'shiyuan_admin_logout_at';
const RECENT_REFRESH_MS = 10_000;
const LOCK_TTL_MS = 15_000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly captchaRequired = false,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function notifyAdminSessionChanged() {
  window.dispatchEvent(new Event(ADMIN_SESSION_CHANGED_EVENT));
}

function sanitizeAdminUser(user: AdminSession['user']): AdminSession['user'] {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    menuPermissions: user.menuPermissions,
  };
}

function parseStoredSession(raw: string | null): AdminSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AdminSession;
    if (!parsed?.user) return null;
    return {
      user: sanitizeAdminUser(parsed.user),
      ...(parsed.expiresAt ? { expiresAt: parsed.expiresAt } : {}),
      ...(parsed.expiresInSeconds ? { expiresInSeconds: parsed.expiresInSeconds } : {}),
    };
  } catch {
    return null;
  }
}

export function getAdminSession(): AdminSession | null {
  try {
    const local = parseStoredSession(window.localStorage.getItem(SESSION_KEY));
    if (local) return local;

    // Migrate the old per-tab sessionStorage format to cross-tab localStorage.
    const tab = parseStoredSession(window.sessionStorage.getItem(SESSION_KEY));
    if (tab) {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(tab));
      window.sessionStorage.removeItem(SESSION_KEY);
    }
    return tab;
  } catch {
    return null;
  }
}

export function saveAdminSession(session: AdminSession): void {
  const expiresAt = session.expiresAt
    ?? (session.expiresInSeconds ? Date.now() + session.expiresInSeconds * 1000 : undefined);
  const payload: AdminSession = {
    user: sanitizeAdminUser(session.user),
    ...(expiresAt ? { expiresAt } : {}),
  };

  try {
    // The HttpOnly cookie is the credential; keep only the UI profile locally.
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
    window.localStorage.removeItem(LOGOUT_AT_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore restricted storage.
  }

  notifyAdminSessionChanged();
}

export function clearAdminSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem(LAST_REFRESH_KEY);
    window.localStorage.removeItem(REFRESH_LOCK_KEY);
    window.localStorage.setItem(LOGOUT_AT_KEY, String(Date.now()));
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore restricted storage.
  }

  notifyAdminSessionChanged();

  if (typeof fetch === 'function') {
    void fetch(`${API_BASE}/auth/logout?scope=admin`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => undefined);
  }
}

type AdminRefreshOutcome = {
  ok: boolean;
  status?: number;
  expiresInSeconds?: number;
  skipped?: boolean;
};

function readRecentAdminRefresh(): AdminRefreshOutcome | null {
  try {
    const raw = window.localStorage.getItem(LAST_REFRESH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; expiresInSeconds?: number };
    if (!parsed.at || Date.now() - parsed.at > RECENT_REFRESH_MS) return null;
    return { ok: true, skipped: true, expiresInSeconds: parsed.expiresInSeconds };
  } catch {
    return null;
  }
}

function markAdminRefreshSuccess(expiresInSeconds?: number) {
  try {
    window.localStorage.setItem(LAST_REFRESH_KEY, JSON.stringify({
      at: Date.now(),
      expiresInSeconds,
    }));
  } catch {
    // Ignore restricted storage.
  }
}

function readAdminLock(): { token: string; expiresAt: number } | null {
  try {
    const raw = window.localStorage.getItem(REFRESH_LOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; expiresAt?: number };
    return parsed?.token && parsed.expiresAt ? { token: parsed.token, expiresAt: parsed.expiresAt } : null;
  } catch {
    return null;
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

async function withAdminRefreshLock(task: () => Promise<AdminRefreshOutcome>): Promise<AdminRefreshOutcome> {
  const recent = readRecentAdminRefresh();
  if (recent) return recent;

  const locks = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { locks?: LockManager }).locks
    : undefined;
  if (locks?.request) {
    try {
      return await locks.request('shiyuan:refresh:admin', async () => {
        const afterWait = readRecentAdminRefresh();
        if (afterWait) return afterWait;
        const result = await task();
        if (result.ok) markAdminRefreshSuccess(result.expiresInSeconds);
        return result;
      });
    } catch {
      // Fall back to the localStorage lock below.
    }
  }

  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + LOCK_TTL_MS;
  while (Date.now() < deadline) {
    const afterWait = readRecentAdminRefresh();
    if (afterWait) return afterWait;

    const current = readAdminLock();
    if (!current || current.expiresAt < Date.now()) {
      try {
        window.localStorage.setItem(REFRESH_LOCK_KEY, JSON.stringify({
          token,
          expiresAt: Date.now() + LOCK_TTL_MS,
        }));
      } catch {
        return task();
      }

      if (readAdminLock()?.token === token) {
        try {
          const result = await task();
          if (result.ok) markAdminRefreshSuccess(result.expiresInSeconds);
          return result;
        } finally {
          if (readAdminLock()?.token === token) {
            try {
              window.localStorage.removeItem(REFRESH_LOCK_KEY);
            } catch {
              // Ignore restricted storage.
            }
          }
        }
      }
    }
    await sleep(100);
  }

  return task();
}

async function performAdminRefresh(): Promise<AdminRefreshOutcome> {
  try {
    const response = await fetch(`${API_BASE}/auth/refresh?scope=admin`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-Admin-Client': '1',
      },
    });
    if (!response.ok) {
      return { ok: false, status: response.status };
    }

    const data = await response.json().catch(() => ({})) as { expiresInSeconds?: number };
    const expiresInSeconds = Number(data?.expiresInSeconds) || undefined;
    const current = getAdminSession();
    if (current) {
      saveAdminSession({ ...current, expiresInSeconds });
    }
    return { ok: true, expiresInSeconds };
  } catch {
    return { ok: false };
  }
}

let refreshPromise: Promise<AdminRefreshOutcome> | null = null;

export function refreshAdminSession(): Promise<AdminRefreshOutcome> {
  refreshPromise ??= withAdminRefreshLock(performAdminRefresh).finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

async function fetchAdminProfile(): Promise<{ ok: boolean; status?: number; user?: AdminSession['user'] }> {
  try {
    const response = await fetch(`${API_BASE}/auth/me`, {
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-Admin-Client': '1',
      },
    });
    if (!response.ok) return { ok: false, status: response.status };

    const user = await response.json() as AdminSession['user'];
    if (!user || user.role !== 'Admin') return { ok: false, status: 403 };
    return { ok: true, user };
  } catch {
    return { ok: false };
  }
}

/**
 * Restores an admin tab from the HttpOnly cookie. This makes a new tab work
 * even when it has no local session profile yet.
 */
export async function hydrateAdminSession(): Promise<boolean> {
  try {
    const logoutAt = Number(window.localStorage.getItem(LOGOUT_AT_KEY) ?? 0);
    if (logoutAt && Date.now() - logoutAt < 10_000) return false;
  } catch {
    // Ignore restricted storage.
  }

  const first = await fetchAdminProfile();
  if (first.ok && first.user) {
    saveAdminSession({ user: first.user });
    return true;
  }
  if (first.status !== 401) return false;

  const refreshed = await refreshAdminSession();
  if (!refreshed.ok) return false;

  const second = await fetchAdminProfile();
  if (second.ok && second.user) {
    saveAdminSession({ user: second.user, expiresInSeconds: refreshed.expiresInSeconds });
    return true;
  }
  return false;
}

async function fetchWithRefresh(path: string, init: RequestInit): Promise<Response> {
  let response = await fetch(`${API_BASE}${path}`, { ...init, credentials: 'include' });
  if (response.status !== 401 || path.startsWith('/auth/')) {
    return response;
  }

  const result = await refreshAdminSession();
  if (result.ok) {
    response = await fetch(`${API_BASE}${path}`, { ...init, credentials: 'include' });
    if (response.status === 401) {
      clearAdminSession();
    }
    return response;
  }

  // Network errors and 5xx must not log the user out.
  if (result.status === 401 || result.status === 403) {
    clearAdminSession();
  }
  return response;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = getAdminSession();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('X-Admin-Client', '1');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (session?.token && !path.startsWith('/auth/')) {
    headers.set('Authorization', `Bearer ${session.token}`);
  }

  const response = await fetchWithRefresh(path, { ...init, headers });
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    const message = typeof payload === 'object' && payload && 'message' in payload
      ? String((payload as { message: unknown }).message)
      : response.status === 413
        ? '文件过大，请上传 25MB 以内的文件'
        : `请求失败（${response.status}）`;
    throw new ApiError(
      message,
      response.status,
      Boolean(payload && typeof payload === 'object' && 'captchaRequired' in payload && (payload as { captchaRequired?: boolean }).captchaRequired),
    );
  }

  return payload as T;
}

export type CaptchaChallenge = {
  challengeId: string;
  mode: 'slider' | 'image';
  background?: string | null;
  piece?: string | null;
  image?: string | null;
  width: number;
  height: number;
  pieceSize: number;
  pieceY: number;
  expiresInSeconds: number;
};

export async function requestCaptcha(scope: string, account: string): Promise<CaptchaChallenge> {
  return apiRequest<CaptchaChallenge>('/auth/captcha', {
    method: 'POST',
    body: JSON.stringify({ scope, account }),
  });
}

export async function loginAdmin(input: {
  email: string;
  password: string;
  secondaryCode?: string;
  captchaChallengeId?: string;
  captchaAnswer?: string;
}): Promise<AdminSession> {
  return apiRequest<AdminSession>('/auth/admin-login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function apiDownload(path: string, filename: string): Promise<void> {
  const session = getAdminSession();
  const headers = new Headers();
  headers.set('X-Admin-Client', '1');
  if (session?.token) headers.set('Authorization', `Bearer ${session.token}`);
  const response = await fetchWithRefresh(path, { headers });
  if (!response.ok) {
    throw new ApiError(`下载失败（${response.status}）`, response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function apiForm<T>(path: string, form: FormData): Promise<T> {
  const session = getAdminSession();
  const headers = new Headers();
  headers.set('Accept', 'application/json');
  headers.set('X-Admin-Client', '1');
  if (session?.token) headers.set('Authorization', `Bearer ${session.token}`);
  const response = await fetchWithRefresh(path, { method: 'POST', body: form, headers });
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = text; }
  }
  if (!response.ok) {
    const message = typeof payload === 'object' && payload && 'message' in payload
      ? String((payload as { message: unknown }).message)
      : response.status === 413
        ? '文件过大，请上传 25MB 以内的文件'
        : `请求失败（${response.status}）`;
    throw new ApiError(
      message,
      response.status,
      Boolean(payload && typeof payload === 'object' && 'captchaRequired' in payload && (payload as { captchaRequired?: boolean }).captchaRequired),
    );
  }
  return payload as T;
}

export type AdminVerificationCodeResponse = {
  sent: boolean;
  expiresInSeconds: number;
  cooldownSeconds: number;
  devCode?: string | null;
};

export async function requestAdminVerificationCode(email: string): Promise<AdminVerificationCodeResponse> {
  return apiRequest<AdminVerificationCodeResponse>('/auth/admin-verification-code', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}
