import type { ReactNode } from 'react';
import { Price } from './Price';
import './PricePair.css';

type PricePairSize = 'sm' | 'md' | 'lg';
type PricePairLayout = 'inline' | 'stack';

type PricePairProps = {
  price?: number | null;
  memberPrice?: number | null;
  /** True when memberPrice was resolved from the public plan list, including 0 for a free tier. */
  memberPriceKnown?: boolean;
  vipFree?: boolean;
  consignment?: boolean;
  size?: PricePairSize;
  layout?: PricePairLayout;
  className?: string;
  memberLabel?: string;
  memberHint?: ReactNode;
};

function hasConfiguredMemberPrice(price?: number | null, memberPrice?: number | null) {
  return typeof memberPrice === 'number'
    && memberPrice > 0
    && (typeof price !== 'number' || memberPrice < price);
}

export function PricePair({
  price,
  memberPrice,
  memberPriceKnown = false,
  vipFree = false,
  consignment = false,
  size = 'sm',
  layout = 'inline',
  className = '',
  memberLabel = '会员价',
  memberHint,
}: PricePairProps) {
  const memberIsFree = vipFree
    || (typeof price === 'number' && price <= 0)
    || (memberPriceKnown && memberPrice === 0);
  const showMember = !consignment
    && (memberPriceKnown || memberIsFree || hasConfiguredMemberPrice(price, memberPrice));
  const originalPrice = typeof price === 'number' ? price : null;

  return (
    <div className={`price-pair price-pair--${size} price-pair--${layout} ${showMember ? 'price-pair--with-member' : 'price-pair--single'} ${className}`.trim()}>
      <span className="price-pair__item price-pair__item--original">
        <span className="price-pair__label">原价</span>
        <Price amount={originalPrice} size={size} />
      </span>
      {showMember ? (
        <span className="price-pair__item price-pair__item--member">
          <span className="price-pair__label">{memberLabel}</span>
          {memberIsFree ? (
            <span className="price-pair__free">免费</span>
          ) : (
            <Price amount={memberPrice} size={size} />
          )}
          {memberHint}
        </span>
      ) : null}
    </div>
  );
}
