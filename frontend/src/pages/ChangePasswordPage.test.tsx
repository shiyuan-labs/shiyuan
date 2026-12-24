import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ChangePasswordPage from './ChangePasswordPage';
import { changePassword } from '../features/auth/authApi';
import { saveUserSession } from '../features/auth/authStore';

vi.mock('../features/auth/authApi', () => ({
  changePassword: vi.fn(),
}));

describe('ChangePasswordPage', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.mocked(changePassword).mockReset();
  });

  it('changes the password and clears the local session', async () => {
    const user = userEvent.setup();
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
    vi.mocked(changePassword).mockResolvedValue({ message: '密码已修改，请重新登录' });

    render(<MemoryRouter><ChangePasswordPage /></MemoryRouter>);

    await user.type(screen.getByLabelText('当前密码'), 'oldpass123');
    await user.type(screen.getByLabelText('新密码'), 'Newpass123!');
    await user.type(screen.getByLabelText('确认新密码'), 'Newpass123!');
    await user.click(screen.getByRole('button', { name: '保存新密码' }));

    expect(changePassword).toHaveBeenCalledWith({ currentPassword: 'oldpass123', newPassword: 'Newpass123!' });
    expect(await screen.findByRole('heading', { name: '密码已修改' })).toBeInTheDocument();
    expect(window.localStorage.getItem('shiyuan_user_token')).toBeNull();
  });

  it('rejects mismatched passwords without calling the API', async () => {
    const user = userEvent.setup();
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });

    render(<MemoryRouter><ChangePasswordPage /></MemoryRouter>);

    await user.type(screen.getByLabelText('当前密码'), 'oldpass123');
    await user.type(screen.getByLabelText('新密码'), 'Newpass123!');
    await user.type(screen.getByLabelText('确认新密码'), 'Otherpass123!');
    await user.click(screen.getByRole('button', { name: '保存新密码' }));

    expect(screen.getByRole('alert')).toHaveTextContent('两次输入的新密码不一致');
    expect(changePassword).not.toHaveBeenCalled();
  });
});
