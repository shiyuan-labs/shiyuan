import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ForgotPasswordPage from './ForgotPasswordPage';
import { requestPasswordResetCode, resetPassword } from '../features/auth/authApi';

vi.mock('../features/auth/authApi', () => ({
  requestPasswordResetCode: vi.fn(),
  resetPassword: vi.fn(),
}));

describe('ForgotPasswordPage', () => {
  afterEach(() => {
    cleanup();
    vi.mocked(requestPasswordResetCode).mockReset();
    vi.mocked(resetPassword).mockReset();
  });

  it('requests a reset code and resets the password', async () => {
    const user = userEvent.setup();
    vi.mocked(requestPasswordResetCode).mockResolvedValue({
      sent: true,
      expiresInSeconds: 600,
      cooldownSeconds: 60,
      devCode: '123456',
    });
    vi.mocked(resetPassword).mockResolvedValue({ message: '密码已重置，请重新登录' });

    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>);

    await user.type(screen.getByLabelText('注册邮箱'), 'user@example.com');
    await user.click(screen.getByRole('button', { name: '获取验证码' }));

    expect(requestPasswordResetCode).toHaveBeenCalledWith('user@example.com');
    expect(screen.getByDisplayValue('123456')).toBeInTheDocument();

    await user.type(screen.getByLabelText('新密码'), 'Newpass123!');
    await user.type(screen.getByLabelText('确认新密码'), 'Newpass123!');
    await user.click(screen.getByRole('button', { name: '重置密码' }));

    expect(resetPassword).toHaveBeenCalledWith({
      account: 'user@example.com',
      verificationCode: '123456',
      newPassword: 'Newpass123!',
    });
    expect(await screen.findByRole('heading', { name: '密码已重置' })).toBeInTheDocument();
  });

  it('rejects mismatched passwords without calling the API', async () => {
    const user = userEvent.setup();

    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>);

    await user.type(screen.getByLabelText('注册邮箱'), 'user@example.com');
    await user.type(screen.getByLabelText('邮箱验证码'), '123456');
    await user.type(screen.getByLabelText('新密码'), 'Newpass123!');
    await user.type(screen.getByLabelText('确认新密码'), 'Otherpass123!');
    await user.click(screen.getByRole('button', { name: '重置密码' }));

    expect(screen.getByRole('alert')).toHaveTextContent('两次输入的新密码不一致');
    expect(resetPassword).not.toHaveBeenCalled();
  });
});
