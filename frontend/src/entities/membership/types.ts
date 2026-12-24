export type MembershipPlan = {
  id: number;
  name: string;
  slug: string;
  durationDays: number;
  price: number;
  discountRate: number;
  maxDiscountRate?: number;
  description?: string;
  isLifetime: boolean;
  badge?: string;
};

export type VipClaimQuota = {
  dailyLimit: number;
  monthlyLimit: number;
  dailyUsed: number;
  monthlyUsed: number;
  dailyRemaining: number;
  monthlyRemaining: number;
  dailyResetAt?: string;
  monthlyResetAt?: string;
};

export type PaymentChannel = {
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
  createdAt: string;
};

export type CreateMembershipOrderInput = {
  planId: number;
  couponCode?: string;
  clientRequestId?: string;
  deviceModel?: string;
  deviceFingerprint?: string;
  location?: string;
  locationConsent?: boolean;
};

export type MembershipOrder = {
  orderNo: string;
  payableAmount: number;
  discountAmount?: number;
  couponCode?: string;
  status: string;
  title?: string;
};

export type MembershipPaymentResult = {
  paid: boolean;
  orderNo?: string;
  status?: string;
};
