import type { CheckoutCoupon } from '../../entities/coupon/api';
import { formatPriceAsStars } from '../../shared/format/stars';
import { formatDateTime } from '../../shared/format/date';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { Button } from '../../shared/ui/Button';
import { Icon } from '../../shared/ui/Icon';
import './CouponPicker.css';

type CouponPickerSheetProps = {
  open: boolean;
  coupons?: CheckoutCoupon[];
  availableCount?: number;
  loading?: boolean;
  errorMessage?: string;
  selectedCode?: string;
  onSelect: (coupon?: CheckoutCoupon) => void;
  onClose: () => void;
};

export function CouponPickerSheet({
  open,
  coupons = [],
  availableCount,
  loading = false,
  errorMessage = '',
  selectedCode,
  onSelect,
  onClose,
}: CouponPickerSheetProps) {
  const usable = typeof availableCount === 'number' ? availableCount : coupons.filter((coupon) => coupon.available).length;

  return (
    <BottomSheet open={open} onClose={onClose} title="选择优惠券" showClose>
      <div className="coupon-picker">
        <p className="coupon-picker__summary">
          {loading ? '正在加载券包…' : usable > 0 ? `有 ${usable} 张可用优惠券` : '暂无可用优惠券'}
        </p>
        {errorMessage ? <p className="coupon-picker__error" role="alert">{errorMessage}</p> : null}

        <button
          type="button"
          className={`coupon-picker__item coupon-picker__item--none${!selectedCode ? ' is-selected' : ''}`}
          onClick={() => { onSelect(undefined); onClose(); }}
        >
          <span>
            <strong>不使用优惠券</strong>
            <small>按当前会员价结算</small>
          </span>
          {!selectedCode ? <Icon name="check" size={18} /> : null}
        </button>

        {!loading && coupons.length === 0 ? (
          <div className="coupon-picker__empty">
            <strong>券包还是空的</strong>
            <p>可前往个人中心「券包」兑换优惠码，兑换后再回来使用。</p>
          </div>
        ) : null}

        <div className="coupon-picker__list" role="list">
          {coupons.map((coupon) => {
            const selected = coupon.code === selectedCode;
            return (
              <button
                key={coupon.id}
                type="button"
                className={[
                  'coupon-picker__item',
                  coupon.available ? '' : 'coupon-picker__item--disabled',
                  selected ? 'is-selected' : '',
                ].filter(Boolean).join(' ')}
                disabled={!coupon.available}
                onClick={() => { onSelect(coupon); onClose(); }}
              >
                <span className="coupon-picker__value">{coupon.discountLabel}</span>
                <span className="coupon-picker__body">
                  <strong>{coupon.name}</strong>
                  <small>{coupon.scopeText}</small>
                  <small>
                    {coupon.expiresAt ? `有效期至 ${formatDateTime(coupon.expiresAt)}` : '长期有效'}
                    {coupon.available ? ` · 可省 ${formatPriceAsStars(coupon.discountAmount)}` : ''}
                  </small>
                  {!coupon.available && coupon.unavailableReason ? (
                    <em>{coupon.unavailableReason}</em>
                  ) : null}
                </span>
                {selected ? <Icon name="check" size={18} /> : null}
              </button>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
}

type CouponSelectButtonProps = {
  coupons?: CheckoutCoupon[];
  availableCount?: number;
  totalCount?: number;
  loading?: boolean;
  errorMessage?: string;
  selected?: CheckoutCoupon | null;
  onClick: () => void;
};

export function CouponSelectButton({
  coupons = [],
  availableCount,
  totalCount,
  loading = false,
  errorMessage = '',
  selected,
  onClick,
}: CouponSelectButtonProps) {
  const usable = typeof availableCount === 'number' ? availableCount : coupons.filter((coupon) => coupon.available).length;
  const total = typeof totalCount === 'number' ? totalCount : coupons.length;
  const text = loading
    ? '正在加载券包…'
    : usable > 0
      ? `有 ${usable} 张可用优惠券`
      : total > 0
        ? '暂无可用优惠券，点开查看原因'
        : '暂无可用优惠券，可先去券包兑换';

  return (
    <button type="button" className="coupon-select" onClick={onClick} aria-label="选择优惠券">
      <span className="coupon-select__icon"><Icon name="receipt" size={18} /></span>
      <span className="coupon-select__body">
        <strong>{selected ? selected.name : text}</strong>
        <small>
          {selected
            ? `${selected.discountLabel} · 可省 ${formatPriceAsStars(selected.discountAmount)}`
            : errorMessage || '下单时可用券包中的优惠券抵扣'}
        </small>
      </span>
      <span className="coupon-select__action">{selected ? '更换' : '选择'} <Icon name="chevron-right" size={16} /></span>
    </button>
  );
}
