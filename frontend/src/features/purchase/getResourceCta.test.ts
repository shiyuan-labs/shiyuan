import { describe, expect, it } from 'vitest';
import { getResourceCta } from './getResourceCta';

describe('getResourceCta', () => {
  it('asks anonymous user to login before purchase', () => {
    expect(getResourceCta({ isLoggedIn: false, isPurchased: false, isUnlocked: false, canVipUnlock: false, canPurchase: true })).toEqual({
      label: '登录后购买',
      action: 'login',
    });
  });

  it('opens purchased resource delivery for owners', () => {
    expect(getResourceCta({ isLoggedIn: true, isPurchased: true, isUnlocked: false, canVipUnlock: false, canPurchase: true })).toEqual({
      label: '查看交付',
      action: 'openDelivery',
    });
  });

  it('opens delivery when resource is unlocked by vip without purchase', () => {
    expect(getResourceCta({ isLoggedIn: true, isPurchased: false, isUnlocked: true, canVipUnlock: false, canPurchase: false })).toEqual({
      label: '查看交付',
      action: 'openDelivery',
    });
  });

  it('disables purchase when backend says resource cannot be purchased', () => {
    expect(getResourceCta({ isLoggedIn: true, isPurchased: false, isUnlocked: false, canVipUnlock: false, canPurchase: false })).toEqual({
      label: '暂不可购买',
      action: 'disabled',
      disabled: true,
    });
  });

  it('prioritizes purchased or unlocked delivery over out of stock state', () => {
    expect(
      getResourceCta({
        isLoggedIn: true,
        isPurchased: false,
        isUnlocked: true,
        canVipUnlock: false,
        canPurchase: false,
        stockStatus: 'outOfStock',
      }),
    ).toEqual({ label: '查看交付', action: 'openDelivery' });

    expect(
      getResourceCta({
        isLoggedIn: true,
        isPurchased: true,
        isUnlocked: false,
        canVipUnlock: false,
        canPurchase: false,
        stockStatus: 'outOfStock',
      }),
    ).toEqual({ label: '查看交付', action: 'openDelivery' });
  });

  it('lets vip users unlock vip resources', () => {
    expect(getResourceCta({ isLoggedIn: true, isPurchased: false, isUnlocked: false, canVipUnlock: true, canPurchase: true })).toEqual({
      label: '会员免费领取',
      action: 'vipUnlock',
    });
  });

  it('shows tomorrow when the daily vip claim quota is exhausted', () => {
    expect(getResourceCta({
      isLoggedIn: true,
      isPurchased: false,
      isUnlocked: false,
      canVipUnlock: true,
      canPurchase: true,
      vipClaimDailyRemaining: 0,
      vipClaimMonthlyRemaining: 5,
    })).toEqual({
      label: '明日可领',
      action: 'disabled',
      disabled: true,
    });
  });

  it('shows next month when the monthly vip claim quota is exhausted', () => {
    expect(getResourceCta({
      isLoggedIn: true,
      isPurchased: false,
      isUnlocked: false,
      canVipUnlock: true,
      canPurchase: true,
      vipClaimDailyRemaining: 2,
      vipClaimMonthlyRemaining: 0,
    })).toEqual({
      label: '下月1日可领',
      action: 'disabled',
      disabled: true,
    });
  });

  it('disables purchase when resource is out of stock', () => {
    expect(
      getResourceCta({ isLoggedIn: true, isPurchased: false, isUnlocked: false, canVipUnlock: false, canPurchase: true, stockStatus: 'outOfStock' }),
    ).toEqual({ label: '暂时缺货', action: 'disabled', disabled: true });
  });

  it('starts purchase for logged in users', () => {
    expect(getResourceCta({ isLoggedIn: true, isPurchased: false, isUnlocked: false, canVipUnlock: false, canPurchase: true })).toEqual({
      label: '立即购买',
      action: 'purchase',
    });
  });
});
