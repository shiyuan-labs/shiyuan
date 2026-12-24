import { http } from '../../shared/api/http';
import type { VipClaimQuota } from '../membership/types';

export type ResourceInventory = {
  capacity?: number | null;
  available?: number | null;
};

export type ResourceCategory = {
  id: number;
  name: string;
  slug: string;
};

export type ResourceDeliveryState = {
  status: 'available' | 'exhausted' | 'expired' | 'inactive';
  remainingOpenCount: number;
  expiresAt?: string;
  firstOpenFree?: boolean;
  graceActive?: boolean;
  graceUntil?: string;
  freeWithinMinutes?: number;
  canOpen?: boolean;
  canSelfReissue?: boolean;
  reissueCount?: number;
  maxOpenCount?: number;
  expireDays?: number;
  description?: string;
};

export type ResourceInteractionUser = {
  name?: string;
  avatarUrl?: string;
};

export type ResourceComment = {
  id: number;
  content: string;
  rating?: number | null;
  verifiedPurchase?: boolean;
  followUpContent?: string;
  followUpAt?: string | null;
  createdAt?: string;
  isMine?: boolean;
  user?: ResourceInteractionUser;
};

export type ResourceQuestion = {
  id: number;
  content: string;
  reply?: string | null;
  createdAt?: string;
  user?: Pick<ResourceInteractionUser, 'name'>;
};

export type ResourceFaqItem = {
  question: string;
  answer: string;
};

export type ResourceDetail = {
  id: number;
  title: string;
  slug: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  focusKeyword?: string | null;
  faqItems?: ResourceFaqItem[];
  summary?: string;
  description?: string;
  coverImage?: string;
  price: number;
  memberPrice?: number;
  isFeatured?: boolean;
  vipIncluded?: boolean;
  demoUrl?: string;
  version?: string;
  compatibility?: string;
  changelog?: string;
  fileList?: string[];
  previewImages?: string[];
  updatedAt?: string;
  tags?: string[];
  views?: number;
  sales?: number;
  category?: ResourceCategory | null;
  currentPrice?: number;
  purchased?: boolean;
  vipFree?: boolean;
  vipClaimable?: boolean;
  vipClaimQuota?: VipClaimQuota | null;
  isConsignment?: boolean;
  unlockedByVip?: boolean;
  unlocked?: boolean;
  canPurchase?: boolean;
  restricted?: boolean;
  inventory?: ResourceInventory;
  delivery?: ResourceDeliveryState | null;
  rating?: { count: number; average: number } | null;
  favorite?: boolean;
};

export type ResourceListCard = {
  id: number;
  title: string;
  slug: string;
  summary?: string;
  description?: string | null;
  coverImage?: string;
  price: number;
  memberPrice?: number;
  isFeatured?: boolean;
  vipIncluded?: boolean;
  views?: number;
  sales?: number;
  tags?: string[];
  inventoryCapacity?: number | null;
  inventoryAvailable?: number | null;
  deliveryExpireDays?: number;
  deliveryMaxOpenCount?: number;
  deliveryWatermarkText?: string;
  version?: string;
  updatedAt?: string;
  previewImages?: string[];
  category?: ResourceCategory | null;
  favorite?: boolean;
  admin?: {
    panUrl?: string;
    extractionCode?: string;
    demoUrl?: string;
  } | null;
};

export type ResourceDetailPayload = {
  resource: ResourceDetail;
  comments?: ResourceComment[];
  questions?: ResourceQuestion[];
  related?: ResourceListCard[];
};

export async function fetchResourceDetail(slug: string): Promise<ResourceDetailPayload> {
  const { data } = await http.get<ResourceDetailPayload>(`/resources/${encodeURIComponent(slug)}`);
  return data;
}
