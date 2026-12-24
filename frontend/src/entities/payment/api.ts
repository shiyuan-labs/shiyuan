import { http } from '../../shared/api/http';

export type OnlinePaymentChannel = {
  id: number;
  name: string;
  code: string;
  provider: string;
  description?: string;
  badge?: string;
  sortOrder: number;
  isActive: boolean;
  supportsResource: boolean;
  supportsMembership: boolean;
};

export type YipayPayment = {
  payUrl: string;
  orderNo: string;
  channelCode: string;
  provider: string;
};

export function onlinePaymentButtonLabel(channels: Array<Pick<OnlinePaymentChannel, 'name'>>): string {
  const names = channels
    .map((channel) => channel.name?.trim())
    .filter((name): name is string => Boolean(name));
  if (names.length === 0) return '使用在线支付';
  return `使用${names.join(' / ')}`;
}

export async function fetchOnlinePaymentChannels(orderType: 'Resource' | 'Membership' | 'Recharge'): Promise<OnlinePaymentChannel[]> {
  const { data } = await http.get<OnlinePaymentChannel[]>('/payment-channels', {
    params: { orderType },
  });
  return (data ?? []).filter((channel) =>
    channel.isActive && channel.provider.toLowerCase() === 'yipay');
}

export async function createYipayPayment(orderNo: string, channelCode: string): Promise<YipayPayment> {
  const { data } = await http.post<YipayPayment>(`/orders/${encodeURIComponent(orderNo)}/yipay`, {
    channelCode,
  });
  return data;
}
