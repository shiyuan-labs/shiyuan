import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import DashboardPage from './DashboardPage';
import { saveUserSession } from '../features/auth/authStore';
import { fetchAccountSummary } from '../entities/account/api';

vi.mock('../entities/account/api', () => ({
  fetchAccountSummary: vi.fn(),
}));

function LocationProbe() {
  const location = useLocation();

  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

describe('DashboardPage auth', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.mocked(fetchAccountSummary).mockReset();
  });

  it('redirects anonymous users to login with dashboard redirect', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/login" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('location')).toHaveTextContent('/login?redirect=%2Fdashboard');
    expect(fetchAccountSummary).not.toHaveBeenCalled();
  });

  it('renders account summary for signed-in users', async () => {
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
    vi.mocked(fetchAccountSummary).mockResolvedValue({
      profile: { id: 1, name: '源仓用户', email: 'user@example.com' },
      stats: { orders: 3, favorites: 5, messages: 2 },
      membership: { active: true, planName: '年度会员', expiresAt: '2026-12-31' },
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/login" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(fetchAccountSummary).toHaveBeenCalledWith());
    expect(await screen.findByText('源仓用户')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '年度会员' })).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('clears the session and goes to login when switching accounts', async () => {
    const user = userEvent.setup();
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
    vi.mocked(fetchAccountSummary).mockResolvedValue({
      profile: { id: 1, name: '源仓用户', email: 'user@example.com' },
      stats: { orders: 0, favorites: 0, messages: 0 },
      membership: { active: false },
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/login" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: '切换账号' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/login?redirect=/dashboard');
    expect(window.localStorage.getItem('shiyuan_user_token')).toBeNull();
  });

  it('clears the session and returns home when logging out', async () => {
    const user = userEvent.setup();
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
    vi.mocked(fetchAccountSummary).mockResolvedValue({
      profile: { id: 1, name: '源仓用户', email: 'user@example.com' },
      stats: { orders: 0, favorites: 0, messages: 0 },
      membership: { active: false },
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: '退出登录' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/');
    expect(window.localStorage.getItem('shiyuan_user_token')).toBeNull();
  });
});
