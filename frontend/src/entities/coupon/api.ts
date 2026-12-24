import { http } from '../../shared/api/http';

export type UserCouponStatus = 'available' | 'used' | 'expired' | 'disabled' | 'notStarted';

export type UserCoupon = {
  id: number;
  couponId: number;
  name: string;
  code: string;
  discountType: 'FixedAmount' | 'Percentage' | string;
  discountValue: number;
  discountLabel: string;
  minimumOrderAmount: number;
  applicableOrderType?: 'Resource' | 'Membership' | string | null;
  applicableCategoryId?: number | null;
  applicableResourceIds?: number[];
  scopeText: string;
  startsAt?: string | null;
  expiresAt?: string | null;
  claimedAt?: string | null;
  usedAt?: string | null;
  usedOrderNo?: string | null;
  status: UserCouponStatus;
  available: boolean;
  unavailableReason?: string | null;
};

export type CheckoutCoupon = UserCoupon & {
  discountAmount: number;
  payableAmount: number;
};

export type CouponListResponse = {
  items: UserCoupon[];
  total: number;
  availableCount: number;
};

export type CheckoutCouponResponse = {
  orderType: string;
  baseAmount: number;
  items: CheckoutCoupon[];
  totalCount: number;
  availableCount: number;
  hasAnyCoupons: boolean;
};

export type CheckoutCouponParams = {
  orderType: 'Resource' | 'Membership';
  resourceId?: number;
  bundleId?: number;
  planId?: number;
};

export async function fetchMyCoupons(): Promise<CouponListResponse> {
  const { data } = await http.get<CouponListResponse>('/account/coupons');
  return data;
}

export async function redeemCoupon(code: string): Promise<{ message: string; item: UserCoupon }> {
  const { data } = await http.post<{ message: string; item: UserCoupon }>('/account/coupons/redeem', { code });
  return data;
}

export async function fetchCheckoutCoupons(params: CheckoutCouponParams): Promise<CheckoutCouponResponse> {
  const search = new URLSearchParams({ orderType: params.orderType });
  if (params.resourceId) search.set('resourceId', String(params.resourceId));
  if (params.bundleId) search.set('bundleId', String(params.bundleId));
  if (params.planId) search.set('planId', String(params.planId));
  const { data } = await http.get<CheckoutCouponResponse>(`/account/coupons/checkout?${search.toString()}`);
  return data;
}
