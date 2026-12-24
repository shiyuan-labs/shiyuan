import { http } from '../../shared/api/http';
import { NOTICE_REFRESH_EVENT } from '../../features/auth/authStore';
import type { VipClaimQuota } from '../membership/types';
import type { ResourceCardData } from '../resource/types';

export type BundleDto = {
  id: number;
  title: string;
  slug: string;
  summary: string;
  description?: string | null;
  coverImage?: string | null;
  badge?: string | null;
  ctaText?: string | null;
  price: number;
  memberPrice?: number | null;
  currentPrice: number;
  resourceIds: number[];
  sortOrder?: number;
  isFeatured?: boolean;
  isActive?: boolean;
  createdAt?: string;
  purchased?: boolean;
  favorite?: boolean;
  hasPurchasedResource?: boolean;
  remainingPrice?: number;
  remainingResourceCount?: number;
  ownedResourceCount?: number;
  vipFreeResourceCount?: number;
  chargeableResourceCount?: number;
  vipFreeDeductedAmount?: number;
  savingsAmount?: number;
  includedResourceCount: number;
};

export type BundleDetailPayload = {
  bundle: BundleDto;
  hasPurchasedResource?: boolean;
  remainingPrice?: number;
  remainingResourceCount?: number;
  ownedResourceCount?: number;
  vipFreeResourceCount?: number;
  chargeableResourceCount?: number;
  vipFreeDeductedAmount?: number;
  vipClaimQuota?: VipClaimQuota | null;
  resources: ResourceCardData[];
};

export type CreateBundleOrderInput = {
  bundleId: number;
  couponCode?: string;
  clientRequestId?: string;
  deviceModel?: string;
  deviceFingerprint?: string;
  location?: string;
  locationConsent?: boolean;
};

export type BundleOrder = {
  orderNo: string;
  payableAmount?: number;
  amount?: number;
  status?: string;
  title?: string;
};

export type BundlePaymentResult = {
  orderNo?: string;
  paid?: boolean;
  status?: string;
};

export async function fetchBundles(): Promise<BundleDto[]> {
  const { data } = await http.get<BundleDto[]>('/bundles');
  return data;
}

export async function fetchBundleDetail(slug: string): Promise<BundleDetailPayload> {
  const { data } = await http.get<BundleDetailPayload>(`/bundles/${encodeURIComponent(slug)}`);
  return data;
}

export async function createBundleOrder(input: CreateBundleOrderInput): Promise<BundleOrder> {
  const { data } = await http.post<BundleOrder>('/orders/bundles', input);
  return data;
}

export async function payBundleOrder(orderNo: string, checkInCoinAmount?: number): Promise<BundlePaymentResult> {
  const query = checkInCoinAmount && checkInCoinAmount > 0
    ? `?checkInCoinAmount=${encodeURIComponent(checkInCoinAmount.toFixed(2))}`
    : '';
  const { data } = await http.post<BundlePaymentResult>(`/orders/${encodeURIComponent(orderNo)}/pay${query}`);
  window.dispatchEvent(new Event(NOTICE_REFRESH_EVENT));
  return data;
}


export async function toggleBundleFavorite(bundleId: number): Promise<{ favorited: boolean }> {
  const { data } = await http.post<{ favorited: boolean }>(`/bundles/${bundleId}/favorite`);
  return data;
}

export async function fetchFavoriteBundles(): Promise<BundleDto[]> {
  const { data } = await http.get<BundleDto[]>('/account/favorite-bundles');
  return data;
}
