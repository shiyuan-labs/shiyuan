import type { MembershipPlan, PaymentChannel } from '../../entities/membership/types';
import type { CheckoutCoupon, CheckoutCouponResponse } from '../../entities/coupon/api';
import { CouponPickerSheet, CouponSelectButton } from '../coupons/CouponPicker';
import { useState } from 'react';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { Button } from '../../shared/ui/Button';
import { formatPriceAsStars } from '../../shared/format/stars';
import './MembershipPurchaseSheet.css';

type MembershipPurchaseSheetProps = {
  open: boolean;
  plan?: MembershipPlan | null;
  channels?: PaymentChannel[];
  couponData?: CheckoutCouponResponse | null;
  couponLoading?: boolean;
  couponError?: string;
  selectedCouponCode?: string;
  onSelectCoupon?: (coupon?: CheckoutCoupon) => void;
  loading?: boolean;
  errorMessage?: string;
  onSubmit: () => void;
  onClose: () => void;
};

export function MembershipPurchaseSheet({
  open,
  plan,
  channels = [],
  couponData = null,
  couponLoading = false,
  couponError = '',
  selectedCouponCode = '',
  onSelectCoupon,
  loading = false,
  errorMessage = '',
  onSubmit,
  onClose,
}: MembershipPurchaseSheetProps) {
  const [couponPickerOpen, setCouponPickerOpen] = useState(false);
  const availableChannels = channels.filter((channel) => channel.isActive && channel.supportsMembership);
  const selectedCoupon = couponData?.items?.find((coupon) => coupon.code === selectedCouponCode) ?? null;
  const payable = selectedCoupon?.available ? selectedCoupon.payableAmount : plan?.price;

  return (
    <BottomSheet open={open} onClose={onClose} title="确认会员订阅">
      <div className="membership-purchase-sheet">
        <p className="membership-purchase-sheet__eyebrow">会员订阅</p>
        <h3>{plan?.name ?? '会员套餐'}</h3>
        {plan?.description ? <p className="membership-purchase-sheet__description">{plan.description}</p> : null}

        <CouponSelectButton
          coupons={couponData?.items}
          availableCount={couponData?.availableCount}
          totalCount={couponData?.totalCount}
          loading={couponLoading}
          errorMessage={couponError}
          selected={selectedCoupon}
          onClick={() => setCouponPickerOpen(true)}
        />

        <dl className="membership-purchase-sheet__meta">
          <div>
            <dt>应付金额</dt>
            <dd>{formatPriceAsStars(payable)}</dd>
          </div>
          <div>
            <dt>优惠券</dt>
            <dd>{selectedCoupon?.name || '未使用'}</dd>
          </div>
          <div>
            <dt>支付方式</dt>
            <dd>{availableChannels.length ? availableChannels.map((channel) => channel.name).join(' / ') : '支付确认时选择'}</dd>
          </div>
        </dl>

        <p className="membership-purchase-sheet__notice">提交会员订单后将进入支付确认。</p>
        {errorMessage ? <p className="membership-purchase-sheet__error" role="alert">{errorMessage}</p> : null}
        <Button type="button" variant="member" onClick={onSubmit} disabled={loading || !plan}>
          {loading ? '下单中...' : '提交会员订单'}
        </Button>
      </div>

      <CouponPickerSheet
        open={couponPickerOpen}
        coupons={couponData?.items}
        availableCount={couponData?.availableCount}
        loading={couponLoading}
        errorMessage={couponError}
        selectedCode={selectedCouponCode}
        onSelect={(coupon) => onSelectCoupon?.(coupon)}
        onClose={() => setCouponPickerOpen(false)}
      />
    </BottomSheet>
  );
}
