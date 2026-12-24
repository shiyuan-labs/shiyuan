import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import LoginPage from './LoginPage';
import { saveUserSession } from '../features/auth/authStore';

vi.mock('../features/auth/authApi', () => ({
  loginUser: vi.fn(),
  loginWithCode: vi.fn(),
  registerUser: vi.fn(),
  requestLoginCode: vi.fn(),
  requestAdminLoginCode: vi.fn(),
}));

function LocationProbe() {
  const location = useLocation();

  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

describe('LoginPage', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it('defaults to password login and offers an email-code login method', () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    expect(screen.getByRole('button', { name: '密码登录' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '邮箱验证码登录' })).toBeInTheDocument();
    expect(screen.getByLabelText('邮箱')).toBeInTheDocument();
    expect(screen.getByLabelText('密码')).toBeInTheDocument();
    expect(screen.queryByLabelText('邮箱二次验证码（管理员）')).not.toBeInTheDocument();
    expect(screen.queryByText('admin@shiyuan.local')).not.toBeInTheDocument();
    expect(screen.queryByText('管理后台')).not.toBeInTheDocument();
  });

  it('renders user login and register forms', async () => {
    const user = userEvent.setup();

    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: '用户登录' })).toBeInTheDocument();
    expect(screen.getByLabelText('邮箱')).toBeInTheDocument();
    expect(screen.getByLabelText('密码')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '忘记密码？' })).toHaveAttribute('href', '/forgot-password');
    expect(screen.getAllByRole('button', { name: '登录' })).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: '注册账号' }));

    expect(screen.getByLabelText('昵称')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '注册' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '《用户协议》' })).toHaveAttribute('href', '/legal/terms');
    expect(screen.getByRole('link', { name: '《隐私政策》' })).toHaveAttribute('href', '/legal/privacy');
    expect(screen.getByRole('link', { name: '《用户协议》' })).not.toHaveAttribute('target');
    expect(screen.getByRole('link', { name: '《隐私政策》' })).not.toHaveAttribute('target');
  });

  it('rejects admin redirects even when casing differs', () => {
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });

    render(
      <MemoryRouter initialEntries={['/login?redirect=%2FAdmin%2Flogin']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('location')).toHaveTextContent('/dashboard');
  });

  it('logs in with an email verification code', async () => {
    const user = userEvent.setup();
    const { loginWithCode, requestLoginCode } = await import('../features/auth/authApi');
    vi.mocked(requestLoginCode).mockResolvedValueOnce({
      sent: true,
      expiresInSeconds: 600,
      cooldownSeconds: 60,
      devCode: '123456',
    });
    vi.mocked(loginWithCode).mockResolvedValueOnce({
      token: 'code-token',
      user: { id: 1, name: '站长', role: 'Admin' },
    });

    render(
      <MemoryRouter initialEntries={['/login?redirect=%2Fdashboard']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: '邮箱验证码登录' }));
    await user.type(screen.getByLabelText('邮箱'), 'owner@example.com');
    await user.click(screen.getByRole('button', { name: '获取验证码' }));

    await waitFor(() => expect(requestLoginCode).toHaveBeenCalledWith('owner@example.com'));
    expect(screen.getByLabelText('邮箱验证码')).toHaveValue('123456');

    await user.click(screen.getByRole('button', { name: '验证码登录' }));

    expect(loginWithCode).toHaveBeenCalledWith({ account: 'owner@example.com', verificationCode: '123456' });
    expect(await screen.findByTestId('location')).toHaveTextContent('/dashboard');
  });
});
