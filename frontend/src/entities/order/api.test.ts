import { beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { fetchFavoriteResources, fetchUserOrders, markNoticeRead } from './api';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('account order/favorite/notice api', () => {
  beforeEach(() => {
    vi.mocked(http.get).mockReset();
    vi.mocked(http.post).mockReset();
  });

  it('maps backend account orders to dashboard orders', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [
        {
          orderNo: 'ORD-001',
          title: '资源订单',
          status: 'Pending',
          payableAmount: 88,
          createdAt: '2026-05-21T00:00:00Z',
          resourceSlug: 'resource-demo',
        },
      ],
    });

    await expect(fetchUserOrders()).resolves.toEqual([
      {
        orderNo: 'ORD-001',
        title: '资源订单',
        status: 'PendingPayment',
        amount: 88,
        createdAt: '2026-05-21T00:00:00Z',
        resourceSlug: 'resource-demo',
      },
    ]);
    expect(http.get).toHaveBeenCalledWith('/account/orders');
  });

  it('requests account favorites and maps cover image resources', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [{ id: 1, slug: 'react-kit', title: 'React 资源', price: 99, coverImage: '/cover.png' }],
    });

    await expect(fetchFavoriteResources()).resolves.toEqual([
      { id: 1, slug: 'react-kit', title: 'React 资源', price: 99, coverImage: '/cover.png' },
    ]);
    expect(http.get).toHaveBeenCalledWith('/account/favorites');
  });

  it('marks account notice read through backend endpoint', async () => {
    vi.mocked(http.post).mockResolvedValueOnce({ data: { success: true } });

    await markNoticeRead(42);

    expect(http.post).toHaveBeenCalledWith('/account/notices/42/read');
  });
});
