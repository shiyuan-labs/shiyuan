import { http } from '../../shared/api/http';
import type { FavoriteResource, UserNotice, UserOrder } from '../order/types';
import type { GrowthSummary } from '../growth/api';

export type AccountSummary = {
  profile: {
    id: number;
    name: string;
    email?: string;
    avatarUrl?: string;
    avatarType?: string;
    avatarKey?: string;
    avatarFrameKey?: string;
    avatarReviewStatus?: string;
    avatarReviewReason?: string;
    pendingAvatarUrl?: string | null;
    level?: number;
    experience?: number;
    isVip?: boolean;
  };
  banned?: boolean;
  banReason?: string;
  violationCount?: number;
  canAppealUnban?: boolean;
  unbanAppealStatus?: string | null;
  stats: {
    orders: number;
    favorites: number;
    messages: number;
  };
  membership?: {
    active: boolean;
    planName?: string;
    isLifetime?: boolean;
    discountRate?: number;
    expiresAt?: string;
  };
  wallet?: {
    starBalance?: number;
    checkInCoinBalance?: number;
    balance?: number;
  };
  growth?: GrowthSummary;
  orders?: UserOrder[];
  favorites?: FavoriteResource[];
  notices?: UserNotice[];
};

type AccountDashboardResponse = {
  user: {
    id: number;
    name: string;
    email?: string;
    avatarUrl?: string;
    approvedAvatarUrl?: string;
    pendingAvatarUrl?: string | null;
    avatarType?: string;
    avatarKey?: string;
    avatarFrameKey?: string;
    avatarReviewStatus?: string;
    avatarReviewReason?: string;
    walletBalance?: number;
    checkInCoinBalance?: number;
    level?: number;
    experience?: number;
    isVip?: boolean;
    banned?: boolean;
    banReason?: string;
    violationCount?: number;
  };
  growth?: GrowthSummary;
  canAppealUnban?: boolean;
  unbanAppealStatus?: string | null;
  vip?: {
    name?: string;
    isLifetime?: boolean;
    discountRate?: number;
    expiresAt?: string;
  } | null;
  stats?: {
    orders?: number;
    purchasedResources?: number;
    favorites?: number;
    pendingOrders?: number;
    tickets?: number;
    pendingRefunds?: number;
  };
  orders?: UserOrder[];
  favorites?: FavoriteResource[];
  notices?: UserNotice[];
  wallet?: {
    starBalance?: number;
    checkInCoinBalance?: number;
    balance?: number;
  };
};

export function mapAccountDashboard(data: AccountDashboardResponse): AccountSummary {
  return {
    profile: {
      id: data.user.id,
      name: data.user.name,
      email: data.user.email,
      avatarUrl: data.user.avatarUrl,
      avatarType: data.user.avatarType,
      avatarKey: data.user.avatarKey,
      avatarFrameKey: data.user.avatarFrameKey,
      avatarReviewStatus: data.user.avatarReviewStatus,
      avatarReviewReason: data.user.avatarReviewReason,
      pendingAvatarUrl: data.user.pendingAvatarUrl,
      level: data.user.level,
      experience: data.user.experience,
      isVip: data.user.isVip,
    },
    banned: Boolean(data.user.banned),
    banReason: data.user.banReason,
    violationCount: data.user.violationCount ?? 0,
    canAppealUnban: Boolean(data.canAppealUnban),
    unbanAppealStatus: data.unbanAppealStatus,
    ...(data.growth ? { growth: data.growth } : {}),
    stats: {
      orders: data.stats?.orders ?? data.stats?.purchasedResources ?? 0,
      favorites: data.stats?.favorites ?? 0,
      messages: data.stats?.tickets ?? 0,
    },
    membership: data.vip
      ? {
          active: true,
          planName: data.vip.name,
          isLifetime: data.vip.isLifetime,
          discountRate: data.vip.discountRate,
          expiresAt: data.vip.expiresAt,
        }
      : { active: false },
    ...(() => {
      const starBalance = typeof data.wallet?.starBalance === 'number'
        ? data.wallet.starBalance
        : typeof data.wallet?.balance === 'number'
          ? data.wallet.balance
          : data.user.walletBalance;
      if (typeof starBalance !== 'number') return {};
      return {
        wallet: {
          starBalance,
          checkInCoinBalance: typeof data.user.checkInCoinBalance === 'number' ? data.user.checkInCoinBalance : 0,
        },
      };
    })(),
    ...(data.orders ? { orders: data.orders } : {}),
    ...(data.favorites ? { favorites: data.favorites } : {}),
    ...(data.notices ? { notices: data.notices } : {}),
  };
}

export async function fetchAccountSummary(): Promise<AccountSummary> {
  const { data } = await http.get<AccountDashboardResponse>('/account/dashboard');
  return mapAccountDashboard(data);
}

export async function uploadAccountAvatar(file: File): Promise<{ avatarUrl: string; avatarReviewStatus?: string; avatarReviewReason?: string; pendingAvatarUrl?: string; message?: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择图片文件');
  }

  const form = new FormData();
  form.append('avatar', file);

  const { data } = await http.post<{ avatarUrl: string; avatarReviewStatus?: string; avatarReviewReason?: string; pendingAvatarUrl?: string; message?: string }>('/account/avatar', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

  return data;
}
