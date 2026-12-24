import { beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { changePassword, deactivateAccount, loginUser, loginWithCode, registerUser, requestAdminLoginCode, requestLoginCode, requestPasswordResetCode, resetPassword } from './authApi';

vi.mock('../../shared/api/http', () => ({
  http: {
    post: vi.fn(),
  },
}));

describe('authApi', () => {
  beforeEach(() => {
    vi.mocked(http.post).mockReset();
  });

  it('maps login account to backend Email field', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { token: 'abc', user: { id: 1, role: 'User', name: '用户' } } });

    await loginUser({ account: 'user@example.com', password: 'secret123' });

    expect(http.post).toHaveBeenCalledWith('/auth/login', { email: 'user@example.com', password: 'secret123' });
  });

  it('sends the admin second factor when provided', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { token: 'abc', user: { id: 1, role: 'Admin', name: '站长' } } });

    await loginUser({ account: 'owner@example.com', password: 'secret123', secondaryCode: '123456' });

    expect(http.post).toHaveBeenCalledWith('/auth/login', {
      email: 'owner@example.com',
      password: 'secret123',
      secondaryCode: '123456',
    });
  });

  it('requests a login verification code and signs in with it', async () => {
    vi.mocked(http.post)
      .mockResolvedValueOnce({ data: { sent: true, expiresInSeconds: 600, cooldownSeconds: 60 } })
      .mockResolvedValueOnce({ data: { token: 'code-token', user: { id: 1, role: 'User', name: '用户' } } });

    await requestLoginCode('user@example.com');
    await loginWithCode({ account: 'user@example.com', verificationCode: '123456' });

    expect(http.post).toHaveBeenNthCalledWith(1, '/auth/login-verification-code', { email: 'user@example.com' });
    expect(http.post).toHaveBeenNthCalledWith(2, '/auth/login-with-code', {
      email: 'user@example.com',
      verificationCode: '123456',
    });
  });

  it('requests an admin login verification code', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { sent: true, expiresInSeconds: 600, cooldownSeconds: 60, devCode: '123456' } });

    await requestAdminLoginCode('admin@example.com');

    expect(http.post).toHaveBeenCalledWith('/auth/admin-verification-code', { email: 'admin@example.com' });
  });

  it('requests password reset codes with the reset purpose', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { sent: true, expiresInSeconds: 600, cooldownSeconds: 60 } });

    await requestPasswordResetCode('user@example.com');

    expect(http.post).toHaveBeenCalledWith('/auth/verification-code', {
      email: 'user@example.com',
      purpose: 'reset',
    });
  });

  it('submits a password reset confirmation', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { message: '密码已重置' } });

    await resetPassword({ account: 'user@example.com', verificationCode: '123456', newPassword: 'newpass123' });

    expect(http.post).toHaveBeenCalledWith('/auth/password-reset/confirm', {
      email: 'user@example.com',
      verificationCode: '123456',
      newPassword: 'newpass123',
    });
  });

  it('submits a password change for the signed-in user', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { message: '密码已修改' } });

    await changePassword({ currentPassword: 'oldpass123', newPassword: 'newpass123' });

    expect(http.post).toHaveBeenCalledWith('/account/change-password', {
      currentPassword: 'oldpass123',
      newPassword: 'newpass123',
    });
  });

  it('submits an account deactivation with confirmation', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { message: '账号已注销' } });

    await deactivateAccount({ password: 'Demo123!', confirm: true });

    expect(http.post).toHaveBeenCalledWith('/account/deactivate', {
      password: 'Demo123!',
      confirm: true,
    });
  });

  it('maps register account to backend Email field', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { token: 'abc', user: { id: 1, role: 'User', name: '用户' } } });

    await registerUser({ name: '新用户', account: 'new@example.com', password: 'secret123', verificationCode: '123456', acceptedTerms: true });

    expect(http.post).toHaveBeenCalledWith('/auth/register', {
      name: '新用户',
      email: 'new@example.com',
      password: 'secret123',
      verificationCode: '123456',
      acceptedTerms: true,
    });
  });
});
