import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { loginUser } from '../features/auth/authApi';
import { clearUserSession } from '../features/auth/authStore';
import LoginPage from '../pages/LoginPage';
import { MobileLayout } from './MobileLayout';

vi.mock('../features/auth/authApi', () => ({
  loginUser: vi.fn(),
  registerUser: vi.fn(),
}));

const mockedLoginUser = vi.mocked(loginUser);

function DashboardProbe() {
  return <h1>个人中心</h1>;
}

describe('MobileLayout session shell', () => {
  afterEach(() => {
    cleanup();
    clearUserSession();
    vi.clearAllMocks();
  });

  it('updates the header login entry to a dashboard avatar after login succeeds', async () => {
    const user = userEvent.setup();
    mockedLoginUser.mockResolvedValueOnce({
      token: 'token-ur03',
      user: { id: 8, role: 'User', name: '演示用户' },
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route element={<MobileLayout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<DashboardProbe />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: '登录' })).toHaveAttribute('href', '/login');

    await user.type(screen.getByLabelText('邮箱'), 'demo@example.com');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.click(screen.getAllByRole('button', { name: '登录' })[1]);

    expect(await screen.findByRole('heading', { name: '个人中心' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('link', { name: '进入个人中心，演示用户' })).toHaveAttribute('href', '/dashboard');
    });
    expect(screen.queryByRole('link', { name: '登录' })).not.toBeInTheDocument();
  });

  it('keeps the current scroll position when only the query string changes', async () => {
    const user = userEvent.setup();
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/dashboard?tab=membership']}>
        <Routes>
          <Route element={<MobileLayout />}>
            <Route
              path="/dashboard"
              element={<Link to="/dashboard?tab=tickets">工单</Link>}
            />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('link', { name: '工单' }));
    expect(scrollTo).not.toHaveBeenCalledWith(0, 0);
    scrollTo.mockRestore();
  });
});
