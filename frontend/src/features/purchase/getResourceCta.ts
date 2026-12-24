export type ResourceStockStatus = 'inStock' | 'outOfStock';

export type ResourceCtaInput = {
  isLoggedIn: boolean;
  isPurchased: boolean;
  isUnlocked: boolean;
  canVipUnlock: boolean;
  canPurchase: boolean;
  stockStatus?: ResourceStockStatus;
  deliveryStatus?: 'available' | 'exhausted' | 'expired' | 'inactive' | null;
  canSelfReissue?: boolean;
  vipClaimDailyRemaining?: number | null;
  vipClaimMonthlyRemaining?: number | null;
};

export type ResourceCtaAction = 'login' | 'openDelivery' | 'vipUnlock' | 'purchase' | 'reissue' | 'disabled';

export type ResourceCta = {
  label: string;
  action: ResourceCtaAction;
  disabled?: boolean;
};

export function getResourceCta({
  isLoggedIn,
  isPurchased,
  isUnlocked,
  canVipUnlock,
  canPurchase,
  stockStatus = 'inStock',
  deliveryStatus,
  canSelfReissue,
  vipClaimDailyRemaining,
  vipClaimMonthlyRemaining,
}: ResourceCtaInput): ResourceCta {
  if (!isLoggedIn) {
    return { label: '登录后购买', action: 'login' };
  }

  if (isPurchased || isUnlocked) {
    if (deliveryStatus && deliveryStatus !== 'available') {
      return { label: canSelfReissue ? '申请补发' : '联系客服补发', action: 'reissue' };
    }
    return { label: '查看交付', action: 'openDelivery' };
  }

  if (!canPurchase) {
    return { label: '暂不可购买', action: 'disabled', disabled: true };
  }

  if (stockStatus === 'outOfStock') {
    return { label: '暂时缺货', action: 'disabled', disabled: true };
  }

  if (canVipUnlock) {
    if (typeof vipClaimMonthlyRemaining === 'number' && vipClaimMonthlyRemaining <= 0) {
      return { label: '下月1日可领', action: 'disabled', disabled: true };
    }
    if (typeof vipClaimDailyRemaining === 'number' && vipClaimDailyRemaining <= 0) {
      return { label: '明日可领', action: 'disabled', disabled: true };
    }
    return { label: '会员免费领取', action: 'vipUnlock' };
  }

  return { label: '立即购买', action: 'purchase' };
}
