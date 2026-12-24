import type { ResourceDetail } from '../../entities/resource/detailApi';
import { OnlinePaymentLink } from '../payment/OnlinePaymentLink';
import { formatStarBalance, formatStarAmount } from '../../shared/format/stars';
import { formatDateTime } from '../../shared/format/date';
import { formatCountdown } from '../../shared/format/countdown';
import { useCountdown } from '../../shared/hooks/useCountdown';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { Price } from '../../shared/ui/Price';
import { ResourceCover } from '../../shared/ui/ResourceCover';
import type { ResourceDelivery, ResourceOrder } from './orderApi';
import type { CheckoutCoupon, CheckoutCouponResponse } from '../../entities/coupon/api';
import { CouponPickerSheet, CouponSelectButton } from '../coupons/CouponPicker';
import { CopyButton } from '../../shared/ui/CopyButton';
import { DeliveryNotice } from '../../shared/ui/DeliveryNotice';
import { ResourceUsageNotice } from '../../shared/ui/ResourceUsageNotice';
import { MemberPriceTierTooltip } from '../membership/MemberPriceTierTooltip';
import { useViewerIsVip } from '../../features/auth/useViewerIsVip';
import { useState } from 'react';
import './ResourceCheckoutSheet.css';

export type CheckoutStep = 'confirm' | 'payment' | 'delivery';

type ResourceCheckoutSheetProps = {
  open: boolean;
  step: CheckoutStep;
  mode: 'purchase' | 'vipUnlock';
  resource: ResourceDetail;
  order: ResourceOrder | null;
  delivery: ResourceDelivery | null;
  balance?: number | null;
  checkInCoinBalance?: number | null;
  checkInCoinAmount?: number;
  onCheckInCoinAmountChange?: (value: number) => void;
  loading?: boolean;
  paying?: boolean;
  errorMessage?: string;
  paymentError?: string;
  couponData?: CheckoutCouponResponse | null;
  couponLoading?: boolean;
  couponError?: string;
  selectedCouponCode?: string;
  onSelectCoupon?: (coupon?: CheckoutCoupon) => void;
  onSubmit: () => void;
  onPay: () => void;
  onClose: () => void;
};

const STEP_TITLES: Record<CheckoutStep, string> = {
  confirm: '确认订单',
  payment: '支付确认',
  delivery: '交付凭证',
};

export function ResourceCheckoutSheet({
  open,
  step,
  mode,
  resource,
  order,
  delivery,
  balance,
  checkInCoinBalance,
  checkInCoinAmount = 0,
  onCheckInCoinAmountChange,
  loading = false,
  paying = false,
  errorMessage = '',
  paymentError = '',
  couponData = null,
  couponLoading = false,
  couponError = '',
  selectedCouponCode = '',
  onSelectCoupon,
  onSubmit,
  onPay,
  onClose,
}: ResourceCheckoutSheetProps) {
  const category = resource.category?.name ?? '货源';
  const price = order?.amount ?? resource.currentPrice ?? resource.price;
  const isVipUnlock = mode === 'vipUnlock';
  const isVip = useViewerIsVip();
  const isMemberViewer = isVip || isVipUnlock;
  const memberLabel = isMemberViewer ? '会员价' : '最低会员价';
  const memberDisplayPrice = isMemberViewer ? (resource.currentPrice ?? resource.memberPrice) : resource.memberPrice;
  const memberHint = !resource.isConsignment ? (
    <MemberPriceTierTooltip
      listPrice={resource.price}
      memberPrice={resource.memberPrice}
      vipIncluded={resource.vipIncluded}
      consignment={resource.isConsignment}
      isMember={isMemberViewer}
    />
  ) : null;
  const hasMemberPrice = !resource.isConsignment
    && (isVipUnlock
      || resource.vipFree
      || resource.price <= 0
      || (typeof resource.memberPrice === 'number' && resource.memberPrice > 0 && resource.memberPrice < resource.price));
  const memberPriceIsFree = isVipUnlock || resource.vipFree || resource.price <= 0;
  const [couponPickerOpen, setCouponPickerOpen] = useState(false);
  const selectedCoupon = couponData?.items?.find((coupon) => coupon.code === selectedCouponCode) ?? null;
  const estimatedPayable = selectedCoupon?.available ? selectedCoupon.payableAmount : price;
  const error = step === 'payment' ? paymentError : errorMessage;
  const paymentRemaining = useCountdown(step === 'payment' ? order?.expiresAt : null);
  const paymentAmount = isVipUnlock ? 0 : price;
  const maxCheckInCoins = Math.max(0, Math.min(paymentAmount, Number(checkInCoinBalance ?? 0)));
  const appliedCheckInCoins = Math.max(0, Math.min(Number(checkInCoinAmount || 0), maxCheckInCoins));
  const starPayable = Math.max(0, paymentAmount - appliedCheckInCoins);

  return (
    <BottomSheet open={open} onClose={onClose} title={STEP_TITLES[step]} full>
      <div className="checkout">
        {step !== 'delivery' || order ? (
          <div className="checkout__progress" aria-label={`当前步骤：${STEP_TITLES[step]}`}>
            <span className={step === 'confirm' ? 'is-current' : 'is-done'}>1 确认</span>
            <span className={step === 'payment' ? 'is-current' : step === 'delivery' ? 'is-done' : ''}>2 支付</span>
            <span className={step === 'delivery' ? 'is-current' : ''}>3 交付</span>
          </div>
        ) : null}

        <div className="checkout__item">
          <ResourceCover
            title={resource.title}
            category={category}
            size="row"
            tone={(resource.id % 3) as 0 | 1 | 2}
            imageUrl={resource.coverImage}
          />
          <div className="checkout__item-body">
            <p className="checkout__kicker">{isVipUnlock ? '会员权益' : '资源'}</p>
            <h3>{resource.title}</h3>
            {resource.summary ? <p className="checkout__summary">{resource.summary}</p> : null}
          </div>
        </div>

        {step === 'confirm' ? (
          <>
            <dl className="checkout__facts">
              <div>
                <dt>原价</dt>
                <dd>
                  <Price amount={resource.price} size="md" />
                </dd>
              </div>
              {hasMemberPrice ? (
                <div>
                  <dt>{memberLabel}</dt>
                  <dd>
                    {memberPriceIsFree ? (
                      <span className="checkout__free-price">免费</span>
                    ) : (
                      <Price amount={memberDisplayPrice} size="md" />
                    )}
                    {memberHint}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>应付</dt>
                <dd>
                  <Price amount={isVipUnlock ? 0 : estimatedPayable} size="lg" />
                </dd>
              </div>
              <div>
                <dt>交付</dt>
                <dd>网盘链接 + 提取码</dd>
              </div>
              <div>
                <dt>支付</dt>
                <dd>星币余额</dd>
              </div>
              <div>
                <dt>余额</dt>
                <dd>{typeof balance === 'number' ? formatStarBalance(balance) : '登录后查看'}</dd>
              </div>
            </dl>

            {!isVipUnlock ? (
              <CouponSelectButton
                coupons={couponData?.items}
                availableCount={couponData?.availableCount}
                totalCount={couponData?.totalCount}
                loading={couponLoading}
                errorMessage={couponError}
                selected={selectedCoupon}
                onClick={() => setCouponPickerOpen(true)}
              />
            ) : null}

            <p className="checkout__notice">
              {isVipUnlock
                ? '确认后生成会员权益订单。'
                : '提交后生成订单，支付成功后在当前页展示交付凭证。'}
            </p>


            {error ? <p className="checkout__error" role="alert">{error}</p> : null}

            <button type="button" className="checkout__primary" onClick={onSubmit} disabled={loading}>
              {loading ? '提交中…' : isVipUnlock ? '确认免费获取' : '提交订单'}
            </button>
          </>
        ) : null}

        {step === 'payment' ? (
          <>
            <dl className="checkout__facts">
              <div>
                <dt>订单号</dt>
                <dd className="checkout__mono">{order?.orderNo ?? '待生成'}</dd>
              </div>
              <div>
                <dt>原价</dt>
                <dd>
                  <Price amount={resource.price} size="md" />
                </dd>
              </div>
              {hasMemberPrice ? (
                <div>
                  <dt>{memberLabel}</dt>
                  <dd>
                    {memberPriceIsFree ? (
                      <span className="checkout__free-price">免费</span>
                    ) : (
                      <Price amount={memberDisplayPrice} size="md" />
                    )}
                    {memberHint}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>应付</dt>
                <dd>
                  <Price amount={isVipUnlock ? 0 : price} size="lg" />
                </dd>
              </div>
              {maxCheckInCoins > 0 && onCheckInCoinAmountChange ? (
                <div>
                  <dt>签到币抵扣</dt>
                  <dd>
                    <input
                      aria-label="签到币抵扣金额"
                      className="checkout__coin-input"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={maxCheckInCoins}
                      step="0.01"
                      value={checkInCoinAmount || ''}
                      placeholder="0"
                      onChange={(event) => {
                        const value = Math.max(0, Math.min(Number(event.target.value) || 0, maxCheckInCoins));
                        onCheckInCoinAmountChange(value);
                      }}
                    />
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>支付方式</dt>
                <dd>{appliedCheckInCoins > 0 ? '签到币 + 星币余额' : '星币余额'}</dd>
              </div>
              <div>
                <dt>星币余额</dt>
                <dd>{typeof balance === 'number' ? formatStarBalance(balance) : '暂不可用'}</dd>
              </div>
              {appliedCheckInCoins > 0 ? (
                <div>
                  <dt>实付星币</dt>
                  <dd>{formatStarBalance(starPayable)}</dd>
                </div>
              ) : null}
              {order?.expiresAt ? (
                <div>
                  <dt>支付截止</dt>
                  <dd>{paymentRemaining !== null && paymentRemaining > 0 ? `剩余 ${formatCountdown(paymentRemaining)}` : '已超时'}</dd>
                </div>
              ) : null}
            </dl>

            {maxCheckInCoins > 0 ? (
              <p className="checkout__notice">
                签到币余额 {formatStarAmount(Number(checkInCoinBalance ?? 0))}，本单最多可抵扣 {formatStarAmount(maxCheckInCoins)} 签到币；剩余金额使用星币余额支付。
              </p>
            ) : null}

            <p className="checkout__notice">
              {isVipUnlock
                ? '确认后生成 0 元会员领取订单，并立即显示交付凭证。'
                : '支付成功后在当前页直接显示网盘链接、提取码和剩余次数。'}
            </p>

            {error ? <p className="checkout__error" role="alert">{error}</p> : null}

            <button type="button" className="checkout__primary" onClick={onPay} disabled={paying}>
              {paying ? '处理中…' : paymentError ? '重试支付' : isVipUnlock ? '确认领取' : '确认支付'}
            </button>
            {order?.orderNo && !isVipUnlock && appliedCheckInCoins <= 0 && (order.amount ?? price) > 0 ? (
              <OnlinePaymentLink
                orderNo={order.orderNo}
                orderType="Resource"
                className="checkout__online-pay"
              />
            ) : null}
            <button type="button" className="checkout__text" onClick={onClose}>
              稍后支付
            </button>
          </>
        ) : null}

        {step === 'delivery' ? (
          <>
            <p className="checkout__success" role="status">交付凭证已生成</p>
            <p className="checkout__notice">
              {delivery?.firstOpenFree
                ? '本次为首次交付，不扣查看次数。5 分钟内重新查看同样不扣次数，请及时保存链接和提取码。'
                : delivery?.graceFree
                  ? '本次在 5 分钟免扣期内，不扣查看次数。请及时保存链接和提取码。'
                  : '本次已消耗 1 次查看；5 分钟内重新查看不扣次数，请及时保存链接和提取码。'}
            </p>

            <dl className="checkout__facts">
              <div>
                <dt>网盘链接</dt>
                <dd className="checkout__link-row">
                  {delivery?.panUrl || delivery?.delivery ? (
                    <>
                      <a href={delivery.panUrl || delivery.delivery} target="_blank" rel="noreferrer">
                        {delivery.panUrl || delivery.delivery}
                      </a>
                      <CopyButton value={delivery.panUrl || delivery.delivery || ''} label="网盘链接" />
                    </>
                  ) : (
                    '暂无链接'
                  )}
                </dd>
              </div>
              <div>
                <dt>提取码</dt>
                <dd className="checkout__link-row">
                  <span className="checkout__mono">{delivery?.extractionCode || '无'}</span>
                  {delivery?.extractionCode ? <CopyButton value={delivery.extractionCode} label="提取码" /> : null}
                </dd>
              </div>
              {typeof delivery?.remainingOpenCount === 'number' ? (
                <div>
                  <dt>剩余查看次数</dt>
                  <dd>{formatStarAmount(delivery.remainingOpenCount)}</dd>
                </div>
              ) : null}
              {delivery?.expiresAt ? (
                <div>
                  <dt>有效期至</dt>
                  <dd>{formatDateTime(delivery.expiresAt)}</dd>
                </div>
              ) : null}
            </dl>

            <DeliveryNotice />
            <ResourceUsageNotice />

            <button type="button" className="checkout__primary" onClick={onClose}>
              完成
            </button>
          </>
        ) : null}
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
