import { beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { fetchAccountSummary } from './api';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
  },
}));

describe('account api', () => {
  beforeEach(() => {
    vi.mocked(http.get).mockReset();
  });

  it('requests backend dashboard endpoint and maps account summary', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        user: { id: 1, name: '源仓用户', email: 'user@example.com' },
        vip: { name: '年度会员', isLifetime: false, discountRate: 0.72, expiresAt: '2026-12-31' },
        stats: { purchasedResources: 3, favorites: 5, pendingOrders: 1, tickets: 2, pendingRefunds: 0 },
      },
    });

    await expect(fetchAccountSummary()).resolves.toEqual({
      profile: { id: 1, name: '源仓用户', email: 'user@example.com', avatarUrl: undefined, avatarReviewStatus: undefined, avatarReviewReason: undefined, pendingAvatarUrl: undefined },
      stats: { orders: 3, favorites: 5, messages: 2 },
      banned: false,
      banReason: undefined,
      violationCount: 0,
      canAppealUnban: false,
      unbanAppealStatus: undefined,
      membership: { active: true, planName: '年度会员', isLifetime: false, discountRate: 0.72, expiresAt: '2026-12-31' },
    });
    expect(http.get).toHaveBeenCalledWith('/account/dashboard');
  });

  it('maps server star balance when the backend includes wallet data', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        user: { id: 1, name: '源仓用户' },
        stats: { purchasedResources: 0, favorites: 0, tickets: 0 },
        wallet: { starBalance: 4410 },
      },
    });

    await expect(fetchAccountSummary()).resolves.toMatchObject({
      wallet: { starBalance: 4410 },
    });
  });

  it('maps wallet.balance when wallet.starBalance is absent', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        user: { id: 1, name: '源仓用户' },
        stats: { purchasedResources: 0, favorites: 0, tickets: 0 },
        wallet: { balance: 20000 },
      } as any,
    });

    await expect(fetchAccountSummary()).resolves.toMatchObject({
      wallet: { starBalance: 20000 },
    });
  });

  it('maps user.walletBalance to starBalance when wallet is absent', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        user: { id: 1, name: '源仓用户', walletBalance: 8800 },
        stats: { purchasedResources: 0, favorites: 0, tickets: 0 },
      } as any,
    });

    await expect(fetchAccountSummary()).resolves.toMatchObject({
      wallet: { starBalance: 8800 },
    });
  });
});
