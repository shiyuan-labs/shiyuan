import { beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { createBundleOrder, fetchBundleDetail, fetchBundles, payBundleOrder } from './api';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const mockedGet = vi.mocked(http.get);
const mockedPost = vi.mocked(http.post);

describe('bundle api', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedPost.mockReset();
  });

  it('fetches bundle DTO list with GET /bundles', async () => {
    const bundles = [
      {
        id: 1,
        title: '交易入门组合包',
        slug: 'starter bundle',
        summary: '新手资源集合',
        description: '完整路径',
        coverImage: 'https://example.com/bundle.png',
        badge: 'HOT',
        ctaText: '一键购买',
        price: 399,
        memberPrice: 299,
        currentPrice: 299,
        resourceIds: [11, 12],
        sortOrder: 1,
        isFeatured: true,
        isActive: true,
        createdAt: '2026-05-21T00:00:00Z',
        purchased: false,
        savingsAmount: 120,
        includedResourceCount: 2,
      },
    ];
    mockedGet.mockResolvedValueOnce({ data: bundles });

    await expect(fetchBundles()).resolves.toEqual(bundles);

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(mockedGet).toHaveBeenCalledWith('/bundles');
  });

  it('fetches bundle detail with encoded slug and resources', async () => {
    const payload = {
      bundle: { id: 2, title: '量化组合包', slug: 'quant/bundle 2026', summary: '量化路径', price: 499, currentPrice: 399, resourceIds: [21], includedResourceCount: 1 },
      resources: [{ id: 21, slug: 'resource/alpha beta', title: 'Alpha 策略', price: 99, memberPrice: 79 }],
    };
    mockedGet.mockResolvedValueOnce({ data: payload });

    await expect(fetchBundleDetail('quant/bundle 2026')).resolves.toEqual(payload);

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(mockedGet).toHaveBeenCalledWith('/bundles/quant%2Fbundle%202026');
  });

  it('creates bundle order with POST /orders/bundles and passes core order fields', async () => {
    const order = { orderNo: 'B-20260521-001', payableAmount: 299, status: 'Pending', title: '交易入门组合包' };
    const payload = {
      bundleId: 1,
      couponCode: 'BUNDLE20',
    };
    mockedPost.mockResolvedValueOnce({ data: order });

    await expect(createBundleOrder(payload)).resolves.toEqual(order);

    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedPost).toHaveBeenCalledWith('/orders/bundles', payload);
  });

  it('pays bundle order through generic order payment endpoint with encoded order number', async () => {
    const result = { paid: true, orderNo: 'B/ORDER 001', status: 'Paid' };
    mockedPost.mockResolvedValueOnce({ data: result });

    await expect(payBundleOrder('B/ORDER 001')).resolves.toEqual(result);

    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedPost).toHaveBeenCalledWith('/orders/B%2FORDER%20001/pay');
  });
});
