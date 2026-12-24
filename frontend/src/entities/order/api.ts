import { http } from '../../shared/api/http';
import type { FavoriteResource, OrderStatus, UserOrder, UserNotice } from './types';

type AccountOrderResponse = {
  orderNo: string;
  title?: string;
  status?: OrderStatus;
  payableAmount?: number;
  checkInCoinUsed?: number;
  amount?: number;
  originalAmount?: number;
  memberPrice?: number | null;
  discountAmount?: number;
  couponDiscountAmount?: number;
  couponCode?: string;
  couponName?: string;
  createdAt?: string;
  expiresAt?: string | null;
  cancellable?: boolean;
  resourceSlug?: string | null;
  resourceSlugs?: string[] | null;
  bundleSlug?: string | null;
  resources?: { slug: string; title: string }[] | null;
  type?: string;
};

type FavoriteResourceResponse = {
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
  coverUrl?: string;
  category?: string | { id: number; name: string; slug: string } | null;
  tags?: string[];
  sales?: number;
  inventoryAvailable?: number;
};

type NoticeResponse = {
  id: number;
  title: string;
  summary?: string;
  content?: string;
  badge?: string;
  level?: string;
  kind?: string;
  targetScope?: string;
  processingStatus?: string;
  processedBy?: string;
  processResult?: string;
  processedAt?: string;
  referenceType?: string;
  referenceId?: number | null;
  isPopup?: boolean;
  closeMode?: string;
  confirmText?: string;
  reopenPolicy?: string;
  reopenDelaySeconds?: number;
  linkUrl?: string;
  isRead?: boolean;
  read?: boolean;
  createdAt?: string;
};

type AccountNoticesResponse = {
  unreadCount?: number;
  isAdmin?: boolean;
  items?: NoticeResponse[];
};

export type NoticeCenterPayload = {
  items: UserNotice[];
  unreadCount: number;
  isAdmin: boolean;
};

function mapOrderStatus(status: OrderStatus | undefined): OrderStatus {
  if (status === 'Pending') {
    return 'PendingPayment';
  }
  return status ?? 'Unknown';
}

export function mapAccountOrder(order: AccountOrderResponse): UserOrder {
  return {
    orderNo: order.orderNo,
    title: order.title || order.orderNo,
    amount: order.payableAmount ?? order.amount,
    ...(typeof order.checkInCoinUsed === 'number' ? { checkInCoinUsed: order.checkInCoinUsed } : {}),
    ...(typeof order.originalAmount === 'number' ? { originalAmount: order.originalAmount } : {}),
    ...(typeof order.memberPrice === 'number' ? { memberPrice: order.memberPrice } : {}),
    ...(typeof order.discountAmount === 'number' ? { discountAmount: order.discountAmount } : {}),
    ...(typeof order.couponDiscountAmount === 'number' ? { couponDiscountAmount: order.couponDiscountAmount } : {}),
    ...(order.couponCode ? { couponCode: order.couponCode } : {}),
    ...(order.couponName ? { couponName: order.couponName } : {}),
    status: mapOrderStatus(order.status),
    ...(order.createdAt ? { createdAt: order.createdAt } : {}),
    ...(order.expiresAt ? { expiresAt: order.expiresAt } : {}),
    ...(typeof order.cancellable === 'boolean' ? { cancellable: order.cancellable } : {}),
    ...(order.resourceSlug ? { resourceSlug: order.resourceSlug } : {}),
    ...(order.resourceSlugs?.length ? { resourceSlugs: order.resourceSlugs } : {}),
    ...(order.bundleSlug ? { bundleSlug: order.bundleSlug } : {}),
    ...(order.resources?.length ? { resources: order.resources } : {}),
    ...(order.type ? { type: order.type } : {}),
  };
}

export function mapFavoriteResource(resource: FavoriteResourceResponse): FavoriteResource {
  return {
    id: resource.id,
    slug: resource.slug,
    title: resource.title,
    ...(typeof resource.price === 'number' ? { price: resource.price } : {}),
    ...(typeof resource.memberPrice === 'number' ? { memberPrice: resource.memberPrice } : {}),
    ...(typeof resource.currentPrice === 'number' ? { currentPrice: resource.currentPrice } : {}),
    ...(resource.vipFree ? { vipFree: true } : {}),
    ...(resource.lifetimeMemberFree ? { lifetimeMemberFree: true } : {}),
    ...(resource.consignment ? { consignment: true } : {}),
    ...(resource.purchased ? { purchased: true } : {}),
    ...(resource.coverImage || resource.coverUrl ? { coverImage: resource.coverImage || resource.coverUrl } : {}),
    ...(resource.category ? { category: resource.category } : {}),
    ...(resource.tags ? { tags: resource.tags } : {}),
    ...(typeof resource.sales === 'number' ? { sales: resource.sales } : {}),
    ...(typeof resource.inventoryAvailable === 'number' ? { inventoryAvailable: resource.inventoryAvailable } : {}),
  };
}

export function mapNotice(notice: NoticeResponse): UserNotice {
  const kind = notice.kind === 'announcement' ? 'announcement' : 'system';
  return {
    id: notice.id,
    title: notice.title,
    content: notice.content || notice.summary,
    read: notice.read ?? notice.isRead ?? false,
    kind,
    ...(notice.targetScope ? { targetScope: notice.targetScope } : {}),
    ...(notice.processingStatus ? { processingStatus: notice.processingStatus } : {}),
    ...(notice.processedBy ? { processedBy: notice.processedBy } : {}),
    ...(notice.processResult ? { processResult: notice.processResult } : {}),
    ...(notice.processedAt ? { processedAt: notice.processedAt } : {}),
    ...(notice.referenceType ? { referenceType: notice.referenceType } : {}),
    ...(typeof notice.referenceId === 'number' ? { referenceId: notice.referenceId } : {}),
    ...(notice.summary ? { summary: notice.summary } : {}),
    ...(notice.badge ? { badge: notice.badge } : {}),
    ...(notice.level ? { level: notice.level } : {}),
    ...(typeof notice.isPopup === 'boolean' ? { isPopup: notice.isPopup } : {}),
    ...(notice.closeMode === 'confirm' || notice.closeMode === 'dismissible' ? { closeMode: notice.closeMode } : {}),
    ...(notice.confirmText ? { confirmText: notice.confirmText } : {}),
    ...(notice.reopenPolicy === 'navigation' || notice.reopenPolicy === 'refresh' || notice.reopenPolicy === 'session' || notice.reopenPolicy === 'delay' || notice.reopenPolicy === 'never' ? { reopenPolicy: notice.reopenPolicy } : {}),
    ...(typeof notice.reopenDelaySeconds === 'number' ? { reopenDelaySeconds: notice.reopenDelaySeconds } : {}),
    ...(notice.linkUrl ? { linkUrl: notice.linkUrl } : {}),
    ...(notice.createdAt ? { createdAt: notice.createdAt } : {}),
  };
}

export async function fetchUserOrders(): Promise<UserOrder[]> {
  const { data } = await http.get<AccountOrderResponse[]>('/account/orders');
  return data.map(mapAccountOrder);
}

export async function cancelUserOrder(orderNo: string): Promise<void> {
  await http.post(`/orders/${encodeURIComponent(orderNo)}/cancel`);
}

export async function fetchFavoriteResources(): Promise<FavoriteResource[]> {
  const { data } = await http.get<FavoriteResourceResponse[]>('/account/favorites');
  return data.map(mapFavoriteResource);
}

export async function fetchNoticeCenter(kind?: 'system' | 'announcement' | 'admin'): Promise<NoticeCenterPayload> {
  const { data } = await http.get<AccountNoticesResponse>('/account/notices', {
    params: kind ? { kind } : undefined,
  });
  const items = (data.items ?? []).map(mapNotice);
  return {
    items,
    unreadCount: data.unreadCount ?? items.filter((notice) => !notice.read).length,
    isAdmin: Boolean(data.isAdmin),
  };
}

export async function fetchUserNotices(kind?: 'system' | 'announcement' | 'admin'): Promise<UserNotice[]> {
  const payload = await fetchNoticeCenter(kind);
  return payload.items;
}

export async function fetchPopupAnnouncements(): Promise<UserNotice[]> {
  const { data } = await http.get<AccountNoticesResponse>('/account/notices', {
    params: { kind: 'announcement', popupOnly: true },
  });
  return (data.items ?? []).map(mapNotice);
}

export async function markNoticeRead(id: number): Promise<void> {
  await http.post(`/account/notices/${encodeURIComponent(String(id))}/read`);
}

export async function markAllNoticesRead(kind?: 'system' | 'announcement' | 'admin'): Promise<void> {
  await http.post('/account/notices/read-all', undefined, {
    params: kind ? { kind } : undefined,
  });
}
