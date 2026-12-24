export type OrderStatus = 'PendingPayment' | 'Paid' | 'Cancelled' | 'Refunding' | 'Refunded' | string;

export type UserOrder = {
  orderNo: string;
  title: string;
  amount?: number;
  checkInCoinUsed?: number;
  originalAmount?: number;
  memberPrice?: number;
  discountAmount?: number;
  couponDiscountAmount?: number;
  couponCode?: string;
  couponName?: string;
  status: OrderStatus;
  createdAt?: string;
  expiresAt?: string;
  cancellable?: boolean;
  resourceSlug?: string;
  resourceSlugs?: string[];
  bundleSlug?: string;
  resources?: { slug: string; title: string }[];
  type?: string;
};

export type FavoriteResource = {
  id: number;
  slug: string;
  title: string;
  price?: number;
  memberPrice?: number;
  currentPrice?: number;
  vipFree?: boolean;
  lifetimeMemberFree?: boolean;
  consignment?: boolean;
  purchased?: boolean;
  coverImage?: string;
  category?: string | { id: number; name: string; slug: string } | null;
  tags?: string[];
  sales?: number;
  inventoryAvailable?: number;
};

export type UserNotice = {
  id: number;
  title: string;
  content?: string;
  summary?: string;
  read: boolean;
  createdAt?: string;
  kind?: 'announcement' | 'system';
  targetScope?: 'All' | 'Admin' | 'User' | 'Vip' | string;
  processingStatus?: 'None' | 'Pending' | 'Processed' | string;
  processedBy?: string;
  processResult?: string;
  processedAt?: string;
  referenceType?: string;
  referenceId?: number | null;
  badge?: string;
  level?: string;
  isPopup?: boolean;
  closeMode?: 'dismissible' | 'confirm';
  confirmText?: string;
  reopenPolicy?: 'navigation' | 'refresh' | 'session' | 'delay' | 'never';
  reopenDelaySeconds?: number;
  linkUrl?: string;
};
