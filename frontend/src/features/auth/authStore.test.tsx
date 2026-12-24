import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { clearUserSession, getUserSession, saveUserSession } from './authStore';
import { RequireAuth } from './RequireAuth';
import { USER_SESSION_EXPIRED_EVENT } from '../../shared/auth/sessionEvents';

function LocationProbe() {
  const location = useLocation();

  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

describe('authStore', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('stores only the non-sensitive profile snapshot', () => {
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });

    expect(localStorage.getItem('shiyuan_user_token')).toBeNull();
    expect(localStorage.getItem('shiyuan_user_session')).toContain('用户');
  });

  it('reads a cookie-backed user session without a local token', () => {
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });

    expect(getUserSession()).toEqual({ token: '', user: { id: 1, role: 'User', name: '用户' } });
  });

  it('clears the profile snapshot and revokes the cookie session', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });

    clearUserSession();

    expect(localStorage.getItem('shiyuan_user_token')).toBeNull();
    expect(localStorage.getItem('shiyuan_user_session')).toBeNull();
    expect(getUserSession()).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/auth/logout?scope=user'), expect.objectContaining({ method: 'POST' }));
  });

  it('stores the access expiry and clears it on logout', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    saveUserSession({ token: 'abc', expiresInSeconds: 1800, user: { id: 1, role: 'User', name: '用户' } });

    expect(Number(localStorage.getItem('shiyuan_user_access_expires_at'))).toBeGreaterThan(Date.now());

    clearUserSession();

    expect(localStorage.getItem('shiyuan_user_access_expires_at')).toBeNull();
  });

  it('returns null for malformed stored user payload', () => {
    window.localStorage.setItem('shiyuan_user_token', 'abc');
    window.localStorage.setItem('shiyuan_user_session', JSON.stringify({ id: '1', role: 'User', name: '用户' }));

    expect(getUserSession()).toBeNull();
  });
});

describe('RequireAuth', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('redirects anonymous users to login with encoded current path', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard?tab=membership&from=vip']}>
        <Routes>
          <Route
            path="/dashboard"
            element={(
              <RequireAuth>
                <div>用户中心</div>
              </RequireAuth>
            )}
          />
          <Route path="/login" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('location')).toHaveTextContent('/login?redirect=%2Fdashboard%3Ftab%3Dmembership%26from%3Dvip');
    expect(screen.queryByText('用户中心')).not.toBeInTheDocument();
  });

  it('redirects when the server confirms the session expired', () => {
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route
            path="/dashboard"
            element={(
              <RequireAuth>
                <div>用户中心</div>
              </RequireAuth>
            )}
          />
          <Route path="/login" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('用户中心')).toBeInTheDocument();

    act(() => {
      window.localStorage.removeItem('shiyuan_user_session');
      window.dispatchEvent(new Event(USER_SESSION_EXPIRED_EVENT));
    });

    expect(screen.getByTestId('location')).toHaveTextContent('/login?redirect=%2Fdashboard');
  });

  it('renders children for signed-in users', () => {
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route
            path="/dashboard"
            element={(
              <RequireAuth>
                <div>用户中心</div>
              </RequireAuth>
            )}
          />
          <Route path="/login" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('用户中心')).toBeInTheDocument();
  });
});
