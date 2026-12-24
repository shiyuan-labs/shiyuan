import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import SessionsPage from './SessionsPage';
import { saveUserSession } from '../features/auth/authStore';
import { fetchAccountSessions, logoutOtherDevices, revokeAccountSession } from '../features/auth/sessionApi';

vi.mock('../features/auth/sessionApi', () => ({
  fetchAccountSessions: vi.fn(),
  revokeAccountSession: vi.fn(),
  logoutOtherDevices: vi.fn(),
}));

const sessions = [
  {
    id: 1,
    createdAt: '2026-11-01T10:00:00Z',
    lastUsedAt: '2026-11-06T01:00:00Z',
    expiresAt: '2026-12-06T01:00:00Z',
    ipAddress: '203.0.113.10',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    isCurrent: true,
  },
  {
    id: 2,
    createdAt: '2026-11-02T10:00:00Z',
    lastUsedAt: '2026-11-05T10:00:00Z',
    expiresAt: '2026-12-05T10:00:00Z',
    ipAddress: '203.0.113.11',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    isCurrent: false,
  },
];

describe('SessionsPage', () => {
  beforeEach(() => {
    saveUserSession({ user: { id: 1, role: 'User', name: '用户' } });
    vi.mocked(fetchAccountSessions).mockResolvedValue(sessions);
    vi.mocked(revokeAccountSession).mockResolvedValue({ success: true, current: false });
    vi.mocked(logoutOtherDevices).mockResolvedValue(1);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.mocked(fetchAccountSessions).mockReset();
    vi.mocked(revokeAccountSession).mockReset();
    vi.mocked(logoutOtherDevices).mockReset();
  });

  it('lists devices and revokes a single session', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><SessionsPage /></MemoryRouter>);

    expect(await screen.findByText('iPhone')).toBeInTheDocument();
    expect(screen.getByText('Windows')).toBeInTheDocument();
    expect(screen.getByText('当前设备')).toBeInTheDocument();

    const revokeButtons = screen.getAllByRole('button', { name: '退出该设备' });
    await user.click(revokeButtons[1]);

    await waitFor(() => expect(revokeAccountSession).toHaveBeenCalledWith(2));
    expect(screen.queryByText('Windows')).not.toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent('该设备已退出登录');
  });

  it('revokes all other devices', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><SessionsPage /></MemoryRouter>);

    await screen.findByText('Windows');
    await user.click(screen.getByRole('button', { name: '退出其他设备' }));

    await waitFor(() => expect(logoutOtherDevices).toHaveBeenCalled());
    expect(screen.queryByText('Windows')).not.toBeInTheDocument();
    expect(screen.getByText('iPhone')).toBeInTheDocument();
  });
});
