import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearUserSession, saveUserSession } from '../features/auth/authStore';
import { UserDrawerMenu } from './UserDrawerMenu';

describe('UserDrawerMenu', () => {
  afterEach(() => {
    cleanup();
    clearUserSession();
  });

  it('does not expose admin entries in user app', () => {
    render(<MemoryRouter><UserDrawerMenu open onClose={() => {}} /></MemoryRouter>);
    expect(screen.queryByText('后台管理')).not.toBeInTheDocument();
    expect(screen.queryByText('/admin/login')).not.toBeInTheDocument();
  });

  it('shows logout instead of login/register after a user session is saved', () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: '演示用户' } });

    render(<MemoryRouter><UserDrawerMenu open onClose={() => {}} /></MemoryRouter>);

    expect(screen.getByRole('button', { name: '退出登录' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '登录 / 注册' })).not.toBeInTheDocument();
  });

  it('clears the session and closes drawer when logging out', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: '演示用户' } });

    render(<MemoryRouter><UserDrawerMenu open onClose={onClose} /></MemoryRouter>);

    await user.click(screen.getByRole('button', { name: '退出登录' }));

    expect(window.localStorage.getItem('shiyuan_user_token')).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });

  it('navigates to home after logout when on a protected page', async () => {
    const user = userEvent.setup();
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: '演示用户' } });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<><UserDrawerMenu open onClose={() => {}} /><p>dashboard</p></>} />
          <Route path="/" element={<p>home</p>} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: '退出登录' }));

    // After logout on /dashboard, should navigate to /
    expect(screen.getByText('home')).toBeInTheDocument();
    expect(screen.queryByText('dashboard')).not.toBeInTheDocument();
  });
});
