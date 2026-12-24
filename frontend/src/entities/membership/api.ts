import { http } from '../../shared/api/http';
import { NOTICE_REFRESH_EVENT } from '../../features/auth/authStore';
import type { CreateMembershipOrderInput, MembershipOrder, MembershipPaymentResult, MembershipPlan, PaymentChannel } from './types';

export async function fetchMembershipPlans(): Promise<MembershipPlan[]> {
  const { data } = await http.get<MembershipPlan[]>('/membership/plans');
  return data;
}

export async function fetchMembershipPaymentChannels(): Promise<PaymentChannel[]> {
  const { data } = await http.get<PaymentChannel[]>('/payment-channels', { params: { orderType: 'Membership' } });
  return data;
}

export async function createMembershipOrder(input: CreateMembershipOrderInput): Promise<MembershipOrder> {
  const { data } = await http.post<MembershipOrder>('/orders/membership', input);
  return data;
}

export async function payMembershipOrder(orderNo: string, checkInCoinAmount?: number): Promise<MembershipPaymentResult> {
  const query = checkInCoinAmount && checkInCoinAmount > 0
    ? `?checkInCoinAmount=${encodeURIComponent(checkInCoinAmount.toFixed(2))}`
    : '';
  const { data } = await http.post<MembershipPaymentResult>(`/orders/${encodeURIComponent(orderNo)}/pay${query}`);
  window.dispatchEvent(new Event(NOTICE_REFRESH_EVENT));
  return data;
}
