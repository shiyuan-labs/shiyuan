import { describe, expect, it } from 'vitest';
import type { MembershipPlan } from './types';
import { buildMembershipTierPrices, lowestMembershipTierPrice, membershipPriceForPlan } from './pricing';

const trial: MembershipPlan = { id: 1, name: '体验VIP', slug: 'trial', durationDays: 7, price: 29, discountRate: 0.15, isLifetime: false };
const monthly: MembershipPlan = { id: 2, name: '包月VIP', slug: 'monthly', durationDays: 30, price: 89, discountRate: 0.25, isLifetime: false };
const lifetime: MembershipPlan = { id: 3, name: '终身VIP', slug: 'lifetime', durationDays: 0, price: 399, discountRate: 0.4, isLifetime: true };

describe('membership pricing', () => {
  it('mirrors the backend floor price for each tier', () => {
    expect(membershipPriceForPlan(390, 260, trial)).toBe(331);
    expect(membershipPriceForPlan(390, 260, monthly)).toBe(292);
    expect(membershipPriceForPlan(390, 260, lifetime)).toBe(260);
  });

  it('makes VIP-included resources free for the lifetime tier only', () => {
    expect(membershipPriceForPlan(420, 300, lifetime, { vipIncluded: true })).toBe(0);
    expect(membershipPriceForPlan(420, 300, monthly, { vipIncluded: true })).toBe(315);
  });

  it('never goes below the configured member price floor', () => {
    expect(membershipPriceForPlan(100, 80, lifetime)).toBe(80);
    expect(membershipPriceForPlan(100, 0, lifetime)).toBe(60);
  });

  it('normalizes legacy discount multipliers', () => {
    const legacy = { ...trial, discountRate: 0.85 };
    expect(membershipPriceForPlan(100, 0, legacy)).toBe(85);
  });

  it('builds tiers and finds the lowest price', () => {
    const tiers = buildMembershipTierPrices(390, 260, [trial, monthly, lifetime]);
    expect(tiers.map((tier) => tier.price)).toEqual([331, 292, 260]);
    expect(lowestMembershipTierPrice(tiers)).toBe(260);
  });
});
