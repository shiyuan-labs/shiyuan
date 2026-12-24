import type { MembershipPlan } from './types';

export type MembershipTierPrice = {
  plan: MembershipPlan;
  price: number;
};

function maxDiscountRate(plan: MembershipPlan) {
  if (typeof plan.maxDiscountRate === 'number' && plan.maxDiscountRate > 0) {
    return plan.maxDiscountRate;
  }
  if (plan.isLifetime) return 0.4;
  if (plan.durationDays <= 7) return 0.15;
  if (plan.durationDays <= 31) return 0.25;
  return 0.4;
}

function normalizedDiscountRate(plan: MembershipPlan) {
  let rate = plan.discountRate;
  if (rate >= 1) rate = 0;
  else if (rate > 0.4) rate = 1 - rate;
  return Math.min(Math.max(rate, 0), maxDiscountRate(plan));
}

/** Mirrors the backend ApplyVipDiscount rule. */
export function membershipPriceForPlan(
  listPrice: number,
  memberPriceFloor: number | null | undefined,
  plan: MembershipPlan,
  options: { vipIncluded?: boolean; consignment?: boolean } = {},
) {
  if (options.consignment || listPrice <= 0) {
    return 0;
  }

  if (plan.isLifetime && options.vipIncluded) {
    return 0;
  }

  const rate = normalizedDiscountRate(plan);
  const discounted = rate > 0 ? Math.floor(listPrice * (1 - rate)) : listPrice;
  const floor = typeof memberPriceFloor === 'number' && memberPriceFloor > 0
    ? Math.floor(memberPriceFloor)
    : 0;
  const payable = floor > 0 ? Math.max(discounted, floor) : discounted;
  return Math.min(Math.max(Math.floor(payable), 0), listPrice);
}

export function buildMembershipTierPrices(
  listPrice: number,
  memberPriceFloor: number | null | undefined,
  plans: MembershipPlan[],
  options: { vipIncluded?: boolean; consignment?: boolean } = {},
): MembershipTierPrice[] {
  return plans.map((plan) => ({
    plan,
    price: membershipPriceForPlan(listPrice, memberPriceFloor, plan, options),
  }));
}

export function lowestMembershipTierPrice(tiers: MembershipTierPrice[], fallback?: number | null) {
  if (tiers.length === 0) {
    return typeof fallback === 'number' && fallback > 0 ? fallback : null;
  }
  return Math.min(...tiers.map((tier) => tier.price));
}
