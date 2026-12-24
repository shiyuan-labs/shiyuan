import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { env } from '../config/env';
import { clearRefreshState, isDefinitiveAuthFailure, runWithRefreshLock, type RefreshOutcome } from '../auth/refreshLock';
import { clearAccessExpiry, notifySessionExpired, notifySessionRefreshed, USER_SESSION_CHANGED_EVENT } from '../auth/sessionEvents';
import { beginGlobalLoading, endGlobalLoading } from './loadingStore';

export type ApiError = { status?: number; message: string; code?: string; requiresSecondaryCode?: boolean; captchaRequired?: boolean };

export function getApiBaseUrl(value = env.apiBaseUrl) {
  return value.replace(/\/+$/, '');
}

export function createApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<{ message?: string; code?: string; requiresSecondaryCode?: boolean; captchaRequired?: boolean }>;

    return {
      status: axiosError.response?.status,
      message: axiosError.response?.data?.message || axiosError.message || '请求失败，请稍后重试',
      code: axiosError.response?.data?.code,
      requiresSecondaryCode: axiosError.response?.data?.requiresSecondaryCode,
      captchaRequired: axiosError.response?.data?.captchaRequired,
    };
  }

  return { message: '请求失败，请稍后重试' };
}

export const http = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 15000,
  withCredentials: true,
});

function dropLegacyAuthToken() {
  try {
    // The server now sets an HttpOnly cookie on the first authenticated
    // request, so the legacy localStorage token can be removed.
    if (window.localStorage.getItem('shiyuan_user_token')) {
      window.localStorage.removeItem('shiyuan_user_token');
    }
  } catch {
    // Ignore storage restrictions.
  }
}

export function readAuthToken() {
  try {
    return window.localStorage.getItem('shiyuan_user_token');
  } catch {
    return null;
  }
}

const AUTH_PATHS = [
  '/auth/login',
  '/auth/admin-login',
  '/auth/login-with-code',
  '/auth/register',
  '/auth/verification-code',
  '/auth/admin-verification-code',
  '/auth/password-reset',
  '/auth/refresh',
  '/auth/logout',
];

function isAuthRequest(url?: string) {
  return AUTH_PATHS.some((path) => (url ?? '').includes(path));
}

let refreshPromise: Promise<RefreshOutcome> | null = null;

async function performUserRefresh(): Promise<RefreshOutcome> {
  try {
    const response = await fetch(`${getApiBaseUrl()}/auth/refresh?scope=user`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return { ok: false, status: response.status };
    }
    const data = await response.json().catch(() => ({})) as { expiresInSeconds?: number };
    const expiresInSeconds = Number(data?.expiresInSeconds) || undefined;
    notifySessionRefreshed(expiresInSeconds);
    return { ok: true, expiresInSeconds };
  } catch {
    return { ok: false };
  }
}

export function ensureUserSessionRefreshed(): Promise<RefreshOutcome> {
  refreshPromise ??= runWithRefreshLock('user', performUserRefresh).finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

function expireCachedUserSession() {
  try {
    window.localStorage.removeItem('shiyuan_user_token');
    window.localStorage.removeItem('shiyuan_user_session');
  } catch {
    // Ignore storage restrictions.
  }
  clearAccessExpiry();
  clearRefreshState('user');
  notifySessionExpired();
  window.dispatchEvent(new Event(USER_SESSION_CHANGED_EVENT));
}

const trackedMutationRequests = new WeakSet<object>();
const mutationMethods = new Set(['post', 'put', 'patch', 'delete']);
const silentLoadingPaths = ['/notices/'];

function isSilentLoadingRequest(config: { url?: string; headers?: unknown }) {
  const url = config.url ?? '';
  if (silentLoadingPaths.some((prefix) => url.includes(prefix))) return true;
  const headers = config.headers as { get?: (name: string) => unknown } | undefined;
  return Boolean(headers?.get?.('X-Silent-Loading'));
}

function finishTrackedRequest(config: object | undefined) {
  if (config && trackedMutationRequests.has(config)) {
    trackedMutationRequests.delete(config);
    endGlobalLoading();
  }
}

http.interceptors.request.use((config) => {
  const url = config.url ?? '';
  const isSessionEstablishingRequest = [
    '/auth/login',
    '/auth/admin-login',
    '/auth/login-with-code',
    '/auth/register',
    '/auth/verification-code',
    '/auth/admin-verification-code',
  ].some((path) => url.includes(path));
  const token = isSessionEstablishingRequest ? null : readAuthToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const method = (config.method ?? 'get').toLowerCase();
  if (mutationMethods.has(method) && !isSilentLoadingRequest(config)) {
    trackedMutationRequests.add(config);
    beginGlobalLoading();
  }
  return config;
});

http.interceptors.response.use(
  (response) => {
    finishTrackedRequest(response.config);
    dropLegacyAuthToken();
    return response;
  },
  async (error: unknown) => {
    const config = (error as { config?: InternalAxiosRequestConfig & { _retry?: boolean } } | null)?.config;
    finishTrackedRequest(config);

    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status === 401 && config?._retry && !isAuthRequest(config.url)) {
      // Refresh already succeeded (or another tab refreshed), but the retried
      // request is still unauthorized: this is a definitive session failure.
      expireCachedUserSession();
    }
    if (status === 401 && config && !config._retry && !isAuthRequest(config.url)) {
      config._retry = true;
      const result = await ensureUserSessionRefreshed();
      if (result.ok) {
        return http.request(config);
      }
      if (isDefinitiveAuthFailure(result)) {
        expireCachedUserSession();
      }
    }

    return Promise.reject(error);
  },
);
