import { describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { createYipayPayment, fetchOnlinePaymentChannels, onlinePaymentButtonLabel } from './api';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const mockedGet = vi.mocked(http.get);
const mockedPost = vi.mocked(http.post);

describe('payment api', () => {
  it('keeps only active Yipay channels', async () => {
    mockedGet.mockResolvedValueOnce({
      data: [
        { id: 1, name: '支付宝', code: 'alipay', provider: 'Yipay', sortOrder: 2, isActive: true, supportsResource: true, supportsMembership: true },
        { id: 2, name: '钱包', code: 'wallet', provider: 'Wallet', sortOrder: 1, isActive: true, supportsResource: true, supportsMembership: true },
        { id: 3, name: '停用通道', code: 'disabled', provider: 'Yipay', sortOrder: 3, isActive: false, supportsResource: true, supportsMembership: true },
      ],
    });

    const channels = await fetchOnlinePaymentChannels('Resource');

    expect(mockedGet).toHaveBeenCalledWith('/payment-channels', { params: { orderType: 'Resource' } });
    expect(channels.map((channel) => channel.code)).toEqual(['alipay']);
  });

  it('creates a Yipay payment and returns the redirect URL', async () => {
    mockedPost.mockResolvedValueOnce({
      data: { payUrl: 'https://z-pay.cn/submit.php?x=1', orderNo: 'R1', channelCode: 'alipay', provider: 'Yipay' },
    });

    await expect(createYipayPayment('R1', 'alipay')).resolves.toMatchObject({
      orderNo: 'R1',
      channelCode: 'alipay',
    });
    expect(mockedPost).toHaveBeenCalledWith('/orders/R1/yipay', { channelCode: 'alipay' });
  });

  it('labels online payment entries from the actually enabled channels', () => {
    expect(onlinePaymentButtonLabel([{ name: '支付宝' }, { name: '微信支付' }])).toBe('使用支付宝 / 微信支付');
    expect(onlinePaymentButtonLabel([{ name: '支付宝' }])).toBe('使用支付宝');
    expect(onlinePaymentButtonLabel([{ name: '微信支付' }])).toBe('使用微信支付');
    expect(onlinePaymentButtonLabel([])).toBe('使用在线支付');
  });
});
