import { afterEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { createApiError, getApiBaseUrl, http } from './http';

describe('http helpers', () => {
  const originalAdapter = http.defaults.adapter;

  afterEach(() => {
    http.defaults.adapter = originalAdapter;
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('normalizes api base url without trailing slash', () => {
    expect(getApiBaseUrl('http://localhost:5234/api/')).toBe('http://localhost:5234/api');
  });

  it('normalizes api base url with multiple trailing slashes', () => {
    expect(getApiBaseUrl('http://localhost:5234/api///')).toBe('http://localhost:5234/api');
  });

  it('normalizes axios response errors with status, message and code', () => {
    const error = new AxiosError(
      'Request failed with status code 401',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
        data: { message: '登录已过期', code: 'TOKEN_EXPIRED' },
      },
    );

    expect(createApiError(error)).toEqual({
      status: 401,
      message: '登录已过期',
      code: 'TOKEN_EXPIRED',
    });
  });

  it('normalizes unknown errors', () => {
    expect(createApiError({}).message).toBe('请求失败，请稍后重试');
  });

  it('adds Authorization header when token exists', async () => {
    window.localStorage.setItem('shiyuan_user_token', 'token-123');
    let capturedConfig: InternalAxiosRequestConfig | undefined;
    http.defaults.adapter = (async (config) => {
      capturedConfig = config;
      return {
        data: null,
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }) as AxiosAdapter;

    await http.get('/profile');

    expect(capturedConfig?.headers.Authorization).toBe('Bearer token-123');
  });

  it('does not block requests or write Authorization when localStorage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('localStorage is blocked', 'SecurityError');
    });
    let capturedConfig: InternalAxiosRequestConfig | undefined;
    http.defaults.adapter = (async (config) => {
      capturedConfig = config;
      return {
        data: null,
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }) as AxiosAdapter;

    await expect(http.get('/profile')).resolves.toMatchObject({ status: 200 });
    expect(capturedConfig?.headers.Authorization).toBeUndefined();
  });
});
