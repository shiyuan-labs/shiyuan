import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  clearAdminSession,
  getAdminSession,
  hydrateAdminSession,
  refreshAdminSession,
  saveAdminSession,
} from './client';

const adminUser = {
  id: 1,
  name: '管理员',
  email: 'admin@example.com',
  role: 'Admin',
  menuPermissions: ['admin.access'],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('admin session handling', () => {
  afterEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('stores the profile and access expiry in localStorage', () => {
    saveAdminSession({ user: adminUser, expiresInSeconds: 1800 });

    const session = getAdminSession();
    expect(session?.user.email).toBe(adminUser.email);
    expect(session?.expiresAt).toBeGreaterThan(Date.now());
    expect(window.sessionStorage.getItem('shiyuan_admin_session')).toBeNull();
  });

  it('migrates a legacy sessionStorage session to localStorage', () => {
    window.sessionStorage.setItem('shiyuan_admin_session', JSON.stringify({ token: 'legacy', user: adminUser }));

    const session = getAdminSession();

    expect(session?.user.email).toBe(adminUser.email);
    expect(window.localStorage.getItem('shiyuan_admin_session')).not.toBeNull();
    expect(window.sessionStorage.getItem('shiyuan_admin_session')).toBeNull();
  });

  it('restores a new tab from the HttpOnly cookie', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(adminUser));
    vi.stubGlobal('fetch', fetchMock);

    const restored = await hydrateAdminSession();

    expect(restored).toBe(true);
    expect(getAdminSession()?.user.role).toBe('Admin');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/auth/me'), expect.objectContaining({ credentials: 'include' }));
  });

  it('reuses a recent refresh instead of rotating the token again', async () => {
    saveAdminSession({ user: adminUser });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, expiresInSeconds: 1800 }));
    vi.stubGlobal('fetch', fetchMock);

    const first = await refreshAdminSession();
    const second = await refreshAdminSession();

    expect(first.ok).toBe(true);
    expect(second.skipped).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the session when refresh fails with a server error', async () => {
    saveAdminSession({ user: adminUser });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'unauthorized' }, 401))
      .mockResolvedValueOnce(jsonResponse({ message: 'server error' }, 500));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/admin/test')).rejects.toMatchObject({ status: 401 });

    expect(getAdminSession()).not.toBeNull();
  });

  it('clears the session when refresh is definitively rejected', async () => {
    saveAdminSession({ user: adminUser });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'unauthorized' }, 401))
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ success: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/admin/test')).rejects.toMatchObject({ status: 401 });

    expect(getAdminSession()).toBeNull();
  });

  it('clears local session on explicit logout', () => {
    saveAdminSession({ user: adminUser });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ success: true })));

    clearAdminSession();

    expect(getAdminSession()).toBeNull();
  });
});
