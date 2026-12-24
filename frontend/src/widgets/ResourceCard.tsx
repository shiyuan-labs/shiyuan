import { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { ResourceCardData } from '../entities/resource/types';
import { formatCompactCount } from '../shared/format/count';
import { formatDate } from '../shared/format/date';
import { MemberPriceTierTooltip } from '../features/membership/MemberPriceTierTooltip';
import { useMembershipPlans } from '../entities/membership/useMembershipPlans';
import { buildMembershipTierPrices, lowestMembershipTierPrice } from '../entities/membership/pricing';
import { useViewerIsVip } from '../features/auth/useViewerIsVip';
import { PricePair } from '../shared/ui/PricePair';
import { ProofStrip } from '../shared/ui/ProofStrip';
import { ResourceCover } from '../shared/ui/ResourceCover';
import { Tag } from '../shared/ui/Tag';
import './ResourceCard.css';

type ResourceCardProps = {
  resource: ResourceCardData;
  variant?: 'grid' | 'row' | 'lead' | 'tile' | 'market' | 'feature';
  onNavigate?: () => void;
};

const countFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });

function categoryName(resource: ResourceCardData) {
  if (!resource.category) {
    return '货源';
  }
  return typeof resource.category === 'string' ? resource.category : resource.category.name;
}

function categoryTone(category: string): 0 | 1 | 2 | 3 {
  if (category.includes('手游')) return 0;
  if (category.includes('端游')) return 1;
  if (category.includes('源码') || category.includes('网站')) return 2;
  if (category.includes('教程')) return 3;
  return 0;
}

export function ResourceCard({ resource, variant = 'grid', onNavigate }: ResourceCardProps) {
  const location = useLocation();
  const isVip = useViewerIsVip();
  const category = categoryName(resource);
  const consignment = resource.consignment ?? resource.tags?.includes('寄售') ?? false;
  const vipFree = Boolean(resource.vipFree);
  const lifetimeMemberFree = Boolean(resource.lifetimeMemberFree) && !consignment;
  const owned = Boolean(resource.purchased);
  const claimed = vipFree && owned;
  const showLowestMemberPrice = !isVip && !consignment;
  const plansQuery = useMembershipPlans(
    showLowestMemberPrice && typeof resource.price === 'number' && resource.price > 0,
  );
  const memberTiers = useMemo(
    () => buildMembershipTierPrices(
      typeof resource.price === 'number' ? resource.price : 0,
      resource.memberPrice,
      plansQuery.data ?? [],
      { vipIncluded: resource.vipIncluded, consignment },
    ),
    [consignment, plansQuery.data, resource.memberPrice, resource.price, resource.vipIncluded],
  );
  const computedLowestMemberPrice = lowestMembershipTierPrice(memberTiers, resource.memberPrice);
  const displayMemberPrice = isVip
    ? (resource.currentPrice ?? resource.memberPrice)
    : (computedLowestMemberPrice ?? resource.memberPrice);
  const displayMemberPriceKnown = isVip
    ? typeof resource.currentPrice === 'number'
      || (typeof resource.memberPrice === 'number' && resource.memberPrice > 0)
    : computedLowestMemberPrice !== null
      && (computedLowestMemberPrice === 0
        || computedLowestMemberPrice < (typeof resource.price === 'number' ? resource.price : 0));
  const tone = categoryTone(category);
  const market = variant === 'market' || variant === 'feature';
  const sales = typeof resource.sales === 'number' ? countFormat.format(resource.sales) : '—';

  return (
    <Link
      className={`resource-card resource-card--${variant}`.trim()}
      to={`/resources/${encodeURIComponent(resource.slug)}`}
      state={{ from: `${location.pathname}${location.search}` }}
      onClick={onNavigate}
    >
      <div className="resource-card__cover">
        <ResourceCover
          title={resource.title}
          category={category}
          size={variant}
          tone={tone}
          imageUrl={resource.coverImage || resource.coverUrl}
          priority={variant === 'feature'}
        />
        {market && consignment ? (
          <span className="resource-card__cover-flag">寄售</span>
        ) : null}
        {lifetimeMemberFree && (market || variant === 'tile') ? (
          <span className="resource-card__cover-flag resource-card__cover-flag--member">
            终身会员免费
          </span>
        ) : null}
      </div>

      <div className="resource-card__body">
        {!market && variant !== 'tile' ? (
          <div className="resource-card__tags">
            <Tag>{category}</Tag>
            {lifetimeMemberFree ? <Tag variant="member">终身会员免费</Tag> : null}
            {consignment ? <Tag variant="consignment">寄售</Tag> : null}
          </div>
        ) : null}
        <h3 className="resource-card__title">{resource.title}</h3>
        {lifetimeMemberFree && (market || variant === 'tile') ? (
          <span className="resource-card__lifetime-free">终身会员免费</span>
        ) : null}

        <div className="resource-card__price-row">
          <PricePair
            price={resource.price}
            memberPrice={displayMemberPrice}
            memberPriceKnown={displayMemberPriceKnown}
            vipFree={vipFree}
            consignment={consignment}
            size={market || variant === 'lead' ? 'md' : 'sm'}
            layout={market || variant === 'lead' || variant === 'row' ? 'inline' : 'stack'}
            memberLabel={showLowestMemberPrice ? '最低会员价' : '会员价'}
            memberHint={!consignment ? (
              <MemberPriceTierTooltip
                listPrice={resource.price}
                memberPrice={resource.memberPrice}
                vipIncluded={resource.vipIncluded}
                consignment={consignment}
                isMember={isVip}
              />
            ) : null}
          />
          {owned ? <span className="resource-card__owned">{claimed ? '已领取' : '已购'}</span> : null}
        </div>

        {variant === 'tile' ? (
          <div className="resource-card__facts">
            <span>已售 {sales}</span>
            <span>库存 {typeof resource.inventoryAvailable === 'number' ? countFormat.format(resource.inventoryAvailable) : '—'}</span>
            <span>热度 {formatCompactCount(resource.views)}</span>
          </div>
        ) : (
          <ProofStrip
            sales={resource.sales}
            stock={resource.inventoryAvailable}
            views={resource.views}
            showHeat
            compact={variant === 'row'}
          />
        )}
        <div className="resource-card__dates">
          <span>上架 {formatDate(resource.publishedAt)}</span>
        </div>
      </div>
    </Link>
  );
}
