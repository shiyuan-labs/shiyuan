export type RechargeBonusResource = {
  id: number;
  title: string;
  slug: string;
};

export type RechargeBonusMembership = {
  planId: number;
  name: string;
  days: number;
  isLifetime: boolean;
};

export type RechargePackage = {
  id: number;
  name: string;
  description?: string;
  badge?: string;
  payAmountCny: number;
  baseStars: number;
  bonusStars: number;
  totalStars: number;
  bonusResources: RechargeBonusResource[];
  bonusMembership?: RechargeBonusMembership | null;
  sortOrder: number;
};

export type RechargeCatalog = {
  enabled: boolean;
  message: string;
  starsPerCny: number;
  packages: RechargePackage[];
};

export type RechargeOrderResult = {
  orderNo: string;
  type: string;
  title: string;
  payableAmount: number;
  createdAt: string;
  expiresAt?: string | null;
};
