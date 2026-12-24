import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatPriceAsStars } from '../../shared/format/stars';
import { Icon } from '../../shared/ui/Icon';
import { buildMembershipTierPrices, lowestMembershipTierPrice } from '../../entities/membership/pricing';
import { useMembershipPlans } from '../../entities/membership/useMembershipPlans';
import { useCurrentMembership } from '../../entities/membership/useCurrentMembership';
import './MemberPriceTierTooltip.css';

type MemberPriceTierTooltipProps = {
  listPrice?: number | null;
  memberPrice?: number | null;
  vipIncluded?: boolean;
  consignment?: boolean;
  isMember?: boolean;
  className?: string;
};

type TooltipPosition = {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
};

const TOOLTIP_WIDTH = 232;
const TOOLTIP_GAP = 8;
const VIEWPORT_PADDING = 12;

function formatTierPrice(price: number) {
  return price <= 0 ? '免费' : formatPriceAsStars(price);
}

function planDuration(plan: { durationDays: number; isLifetime: boolean }) {
  return plan.isLifetime ? '终身' : `${plan.durationDays} 天`;
}

export function MemberPriceTierTooltip({
  listPrice,
  memberPrice,
  vipIncluded = false,
  consignment = false,
  isMember = false,
  className = '',
}: MemberPriceTierTooltipProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<TooltipPosition | null>(null);
  const hoverCapable = useMemo(
    () => typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(hover: hover)').matches,
    [],
  );
  const rootRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const tooltipId = useId();
  const enabled = !consignment
    && typeof listPrice === 'number'
    && listPrice > 0
    && (typeof memberPrice === 'number' || vipIncluded);
  const plansQuery = useMembershipPlans(open && enabled);
  const membershipQuery = useCurrentMembership(open && enabled && isMember);
  const tiers = useMemo(
    () => buildMembershipTierPrices(
      typeof listPrice === 'number' ? listPrice : 0,
      memberPrice,
      plansQuery.data ?? [],
      { vipIncluded, consignment },
    ),
    [consignment, listPrice, memberPrice, plansQuery.data, vipIncluded],
  );
  const lowestPrice = lowestMembershipTierPrice(tiers, memberPrice);
  const membership = membershipQuery.data;
  const currentTier = isMember
    ? tiers.find((tier) => tier.plan.name === membership?.planName)
      ?? tiers.find((tier) => tier.plan.isLifetime === membership?.isLifetime
        && typeof membership?.discountRate === 'number'
        && tier.plan.discountRate === membership.discountRate)
      ?? null
    : null;
  const memberTierUnavailable = isMember && !membershipQuery.isLoading && !currentTier;

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 140);
  };

  const openTooltip = () => {
    clearCloseTimer();
    setOpen(true);
  };

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const width = Math.min(TOOLTIP_WIDTH, window.innerWidth - VIEWPORT_PADDING * 2);
    const left = Math.min(
      Math.max(VIEWPORT_PADDING, rect.right - width),
      window.innerWidth - width - VIEWPORT_PADDING,
    );
    const placeBelow = rect.top < 240;

    setPosition(placeBelow
      ? { left, width, top: rect.bottom + TOOLTIP_GAP }
      : { left, width, bottom: window.innerHeight - rect.top + TOOLTIP_GAP });
  }, []);

  useEffect(() => () => clearCloseTimer(), []);

  useEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);

    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || bubbleRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, updatePosition]);

  if (!enabled) {
    return null;
  }

  const tooltip = open && position && typeof document !== 'undefined' ? createPortal(
    <span
      ref={bubbleRef}
      id={tooltipId}
      className="member-price-tier__bubble member-price-tier__bubble--fixed"
      role="tooltip"
      style={{
        left: position.left,
        width: position.width,
        ...(typeof position.top === 'number' ? { top: position.top } : { bottom: position.bottom }),
      }}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onMouseEnter={hoverCapable ? openTooltip : undefined}
      onMouseLeave={hoverCapable ? scheduleClose : undefined}
    >
      <span className="member-price-tier__title">各档位会员价</span>
      {plansQuery.isLoading ? (
        <span className="member-price-tier__state">正在加载会员档位…</span>
      ) : plansQuery.isError ? (
        <span className="member-price-tier__state">
          会员价暂不可用{lowestPrice !== null ? `，当前最低 ${formatTierPrice(lowestPrice)}` : ''}
        </span>
      ) : tiers.length === 0 ? (
        <span className="member-price-tier__state">
          暂无会员档位{lowestPrice !== null ? `，当前最低 ${formatTierPrice(lowestPrice)}` : ''}
        </span>
      ) : (
        <>
          {isMember && membershipQuery.isLoading ? (
            <span className="member-price-tier__state">正在确认当前会员档位…</span>
          ) : null}
          <span className="member-price-tier__rows">
            {tiers.map((tier) => {
              const isCurrent = isMember && tier.plan.id === currentTier?.plan.id;
              return (
                <span
                  key={tier.plan.id}
                  className={`member-price-tier__row${isCurrent ? ' is-current' : ''}`}
                >
                  <span className="member-price-tier__plan">
                    <strong>{tier.plan.name}</strong>
                    <small>{planDuration(tier.plan)}</small>
                  </span>
                  <strong className="member-price-tier__price">{formatTierPrice(tier.price)}</strong>
                </span>
              );
            })}
          </span>
        </>
      )}
      <span className="member-price-tier__note">
        {isMember
          ? membershipQuery.isLoading
            ? '正在确认当前会员档位…'
            : memberTierUnavailable
              ? '当前会员档位暂不可用，续费后可重新查看'
              : '红色为当前会员档位，续费或升级后按新档位结算'
          : '按当前资源原价计算，开通后按对应档位结算'}
      </span>
    </span>,
    document.body,
  ) : null;

  return (
    <>
      <span
        ref={rootRef}
        className={`member-price-tier ${className}`.trim()}
        onMouseEnter={hoverCapable ? openTooltip : undefined}
        onMouseLeave={hoverCapable ? scheduleClose : undefined}
      >
        <button
          ref={triggerRef}
          type="button"
          className="member-price-tier__trigger"
          aria-label="查看各档位会员价"
          aria-expanded={open}
          aria-controls={tooltipId}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (hoverCapable) {
              openTooltip();
            } else {
              setOpen((current) => !current);
            }
          }}
          onFocus={hoverCapable ? openTooltip : undefined}
        >
          <Icon name="info" size={13} />
        </button>
      </span>
      {tooltip}
    </>
  );
}
