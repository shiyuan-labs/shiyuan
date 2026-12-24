import { beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { createMembershipOrder, fetchMembershipPaymentChannels, fetchMembershipPlans, payMembershipOrder } from './api';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const mockedGet = vi.mocked(http.get);
const mockedPost = vi.mocked(http.post);

describe('membership api', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedPost.mockReset();
  });

  it('fetches membership plans with GET /membership/plans', async () => {
    const plans = [
      {
        id: 1,
        name: '年度会员',
        slug: 'annual',
        durationDays: 365,
        price: 199,
        discountRate: 0.8,
        description: '年度会员套餐',
        isLifetime: false,
        badge: 'HOT',
      },
    ];
    mockedGet.mockResolvedValueOnce({ data: plans });

    await expect(fetchMembershipPlans()).resolves.toEqual(plans);

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(mockedGet).toHaveBeenCalledWith('/membership/plans');
  });

  it("fetches membership payment channels with orderType='Membership'", async () => {
    const channels = [
      {
        id: 10,
        name: '支付宝',
        code: 'alipay',
        provider: 'Alipay',
        description: '支付宝支付',
        badge: '推荐',
        sortOrder: 1,
        isActive: true,
        supportsResource: true,
        supportsMembership: true,
        createdAt: '2026-05-21T00:00:00Z',
      },
    ];
    mockedGet.mockResolvedValueOnce({ data: channels });

    await expect(fetchMembershipPaymentChannels()).resolves.toEqual(channels);

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(mockedGet).toHaveBeenCalledWith('/payment-channels', { params: { orderType: 'Membership' } });
  });

  it('creates a membership order with POST /orders/membership and plan/coupon payload', async () => {
    const payload = { planId: 1, couponCode: 'VIP20' };
    const order = {
      orderNo: 'M-20260521-001',
      payableAmount: 159,
      discountAmount: 40,
      couponCode: 'VIP20',
      status: 'Pending',
      title: '年度会员',
    };
    mockedPost.mockResolvedValueOnce({ data: order });

    await expect(createMembershipOrder(payload)).resolves.toEqual(order);

    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedPost).toHaveBeenCalledWith('/orders/membership', payload);
  });

  it('passes membership order coupon and device fields through to POST /orders/membership', async () => {
    const order = {
      orderNo: 'M-20260521-002',
      payableAmount: 199,
      status: 'Pending',
      title: '年度会员',
    };
    mockedPost.mockResolvedValueOnce({ data: order });

    await expect(
      createMembershipOrder({
        planId: 1,
        couponCode: 'VIP20',
      }),
    ).resolves.toEqual(order);

    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedPost).toHaveBeenCalledWith('/orders/membership', {
      planId: 1,
      couponCode: 'VIP20',
    });
  });

  it('pays a membership order through the generic order payment endpoint', async () => {
    const paymentResult = { paid: true, orderNo: 'VIP-ORDER-001', status: 'Paid' };
    mockedPost.mockResolvedValueOnce({ data: paymentResult });

    await expect(payMembershipOrder('VIP-ORDER-001')).resolves.toEqual(paymentResult);

    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedPost).toHaveBeenCalledWith('/orders/VIP-ORDER-001/pay');
  });
});
