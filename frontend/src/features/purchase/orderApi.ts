import { http } from '../../shared/api/http';
import { NOTICE_REFRESH_EVENT } from '../../features/auth/authStore';
import { getLocationConsent } from '../privacy/locationConsent';
import { requestOrderLocation } from './orderClientMeta';

export type CreateResourceOrderInput = {
  resourceId: number;
  slug: string;
  clientRequestId?: string;
  deviceModel?: string;
  deviceFingerprint?: string;
  location?: string;
  locationConsent?: boolean;
};

export type ResourceOrder = {
  orderNo: string;
  amount?: number;
  status?: string;
  createdAt?: string;
  expiresAt?: string;
};

export type ResourcePaymentResult = {
  orderNo?: string;
  paid?: boolean;
  status?: string;
  balance?: number;
  checkInCoinBalance?: number;
};

export type OrderStatusResult = {
  orderNo: string;
  title?: string;
  type?: string;
  status?: string;
  payableAmount?: number;
  checkInCoinUsed?: number;
  paidAt?: string | null;
  balance?: number;
  checkInCoinBalance?: number;
};

export type ResourceDelivery = {
  panUrl?: string;
  extractionCode?: string;
  delivery?: string;
  remainingOpenCount?: number;
  expiresAt?: string;
  firstOpenFree?: boolean;
  graceFree?: boolean;
  freeReason?: 'first' | 'grace' | null;
  graceUntil?: string;
  freeWithinMinutes?: number;
};

export async function createResourceOrder(input: CreateResourceOrderInput): Promise<ResourceOrder> {
  const { data } = await http.post<ResourceOrder>('/orders/resource', input);
  return data;
}

export async function payResourceOrder(orderNo: string, checkInCoinAmount?: number): Promise<ResourcePaymentResult> {
  const query = checkInCoinAmount && checkInCoinAmount > 0
    ? `?checkInCoinAmount=${encodeURIComponent(checkInCoinAmount.toFixed(2))}`
    : '';
  const { data } = await http.post<ResourcePaymentResult>(`/orders/${encodeURIComponent(orderNo)}/pay${query}`);
  window.dispatchEvent(new Event(NOTICE_REFRESH_EVENT));
  return data;
}

/**
 * Fire-and-forget location backfill. Order creation no longer waits for the GPS;
 * once the browser returns a coordinate we attach it to the new order.
 */
export async function syncOrderLocation(orderNo: string): Promise<void> {
  if (getLocationConsent() !== 'accepted') return;
  try {
    const location = await requestOrderLocation(20000);
    if (!location) return;
    await http.post(`/orders/${encodeURIComponent(orderNo)}/location`, {
      location,
      locationConsent: true,
    }, {
      headers: { 'X-Silent-Loading': '1' },
    });
    window.dispatchEvent(new Event('shiyuan:order-location-updated'));
  } catch {
    // Location is best-effort and must never break checkout.
  }
}

export async function fetchOrderStatus(orderNo: string): Promise<OrderStatusResult> {
  const { data } = await http.get<OrderStatusResult>(`/orders/${encodeURIComponent(orderNo)}`);
  return data;
}

export async function openResourceDelivery(slug: string): Promise<ResourceDelivery> {
  const { data } = await http.post<ResourceDelivery>(`/resources/${encodeURIComponent(slug)}/delivery-open`);
  return data;
}

export type ResourceDeliveryReissue = {
  mode: 'reissued' | 'ticket';
  message: string;
  ticketId?: number;
  remainingOpenCount?: number;
  expiresAt?: string;
};

export async function requestResourceDeliveryReissue(slug: string): Promise<ResourceDeliveryReissue> {
  const { data } = await http.post<ResourceDeliveryReissue>(`/resources/${encodeURIComponent(slug)}/delivery-reissue`);
  return data;
}
