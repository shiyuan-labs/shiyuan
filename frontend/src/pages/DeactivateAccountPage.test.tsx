import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import DeactivateAccountPage from './DeactivateAccountPage';
import { deactivateAccount } from '../features/auth/authApi';
import { saveUserSession } from '../features/auth/authStore';

vi.mock('../features/auth/authApi', () => ({
  deactivateAccount: vi.fn(),
}));

describe('DeactivateAccountPage', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.mocked(deactivateAccount).mockReset();
  });

  it('requires confirmation before deactivating', async () => {
    const user = userEvent.setup();
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });

    render(<MemoryRouter><DeactivateAccountPage /></MemoryRouter>);

    await user.type(screen.getByLabelText('当前密码'), 'Demo123!');
    await user.click(screen.getByRole('button', { name: '确认注销账号' }));

    expect(screen.getByRole('alert')).toHaveTextContent('请确认你了解注销后果');
    expect(deactivateAccount).not.toHaveBeenCalled();
  });

  it('deactivates the account and clears the local session', async () => {
    const user = userEvent.setup();
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
    vi.mocked(deactivateAccount).mockResolvedValue({ message: '账号已注销' });

    render(<MemoryRouter><DeactivateAccountPage /></MemoryRouter>);

    await user.type(screen.getByLabelText('当前密码'), 'Demo123!');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: '确认注销账号' }));

    expect(deactivateAccount).toHaveBeenCalledWith({ password: 'Demo123!', confirm: true });
    expect(await screen.findByRole('heading', { name: '账号已注销' })).toBeInTheDocument();
    expect(window.localStorage.getItem('shiyuan_user_token')).toBeNull();
  });
});
