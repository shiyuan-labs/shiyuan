import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { BundleOrder } from '../../entities/bundle/api';
import type { CheckoutCoupon, CheckoutCouponResponse } from '../../entities/coupon/api';
import { formatStarAmount, formatStarBalance } from '../../shared/format/stars';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { Price } from '../../shared/ui/Price';
import { ResourceCover } from '../../shared/ui/ResourceCover';
import { CouponPickerSheet, CouponSelectButton } from '../coupons/CouponPicker';
import { OnlinePaymentLink } from '../payment/OnlinePaymentLink';
import './ResourceCheckoutSheet.css';

export type BundleCheckoutStep = 'confirm' | 'payment' | 'success';

export type BundleCheckoutSubject = {
  title: string;
  summary?: string;
  coverImage?: string;
  badge?: string;
  price: number;
  resourceCount: number;
};

type BundleCheckoutSheetProps = {
  open: boolean;
  step: BundleCheckoutStep;
  subject: BundleCheckoutSubject;
  order: BundleOrder | null;
  balance?: number | null;
  checkInCoinBalance?: number | null;
  checkInCoinAmount?: number;
  onCheckInCoinAmountChange?: (value: number) => void;
  loading?: boolean;
  paying?: boolean;
  errorMessage?: string;
  paymentError?: string;
  successMessage?: string;
  couponData?: CheckoutCouponResponse | null;
  couponLoading?: boolean;
  couponError?: string;
  selectedCouponCode?: string;
  onSelectCoupon?: (coupon?: CheckoutCoupon) => void;
  onSubmit: () => void;
  onPay: () => void;
  onClose: () => void;
};

const STEP_TITLES: Record<BundleCheckoutStep, string> = {
  confirm: '确认订单',
  payment: '支付确认',
  success: '支付成功',
};

export function BundleCheckoutSheet({
  open,
  step,
  subject,
  order,
  balance,
  checkInCoinBalance,
  checkInCoinAmount = 0,
  onCheckInCoinAmountChange,
  loading = false,
  paying = false,
  errorMessage = '',
  paymentError = '',
  successMessage = '',
  couponData = null,
  couponLoading = false,
  couponError = '',
  selectedCouponCode = '',
  onSelectCoupon,
  onSubmit,
  onPay,
  onClose,
}: BundleCheckoutSheetProps) {
  const [couponPickerOpen, setCouponPickerOpen] = useState(false);
  const selectedCoupon = couponData?.items?.find((coupon) => coupon.code === selectedCouponCode) ?? null;
  const basePrice = order?.payableAmount ?? order?.amount ?? subject.price;
  const estimatedPayable = selectedCoupon?.available ? selectedCoupon.payableAmount : basePrice;
  const maxCheckInCoins = Math.max(0, Math.min(basePrice, Number(checkInCoinBalance ?? 0)));
  const appliedCheckInCoins = Math.max(0, Math.min(Number(checkInCoinAmount || 0), maxCheckInCoins));
  const starPayable = Math.max(0, basePrice - appliedCheckInCoins);
  const error = step === 'payment' ? paymentError : errorMessage;

  return (
    <>
      <BottomSheet open={open} onClose={onClose} title={STEP_TITLES[step]} full>
        <div className="checkout">
          <div className="checkout__progress" aria-label={`当前步骤：${STEP_TITLES[step]}`}>
            <span className={step === 'confirm' ? 'is-current' : 'is-done'}>1 确认</span>
            <span className={step === 'payment' ? 'is-current' : step === 'success' ? 'is-done' : ''}>2 支付</span>
            <span className={step === 'success' ? 'is-current' : ''}>3 完成</span>
          </div>

          <div className="checkout__item">
            <ResourceCover
              title={subject.title}
              category="组合包"
              size="row"
              tone={0}
              imageUrl={subject.coverImage}
            />
            <div className="checkout__item-body">
              <p className="checkout__kicker">组合包</p>
              <h3>{subject.title}</h3>
              {subject.summary ? <p className="checkout__summary">{subject.summary}</p> : null}
            </div>
          </div>

          {step === 'confirm' ? (
            <>
              <dl className="checkout__facts">
                <div>
                  <dt>价格</dt>
                  <dd><Price amount={estimatedPayable} size="lg" /></dd>
                </div>
                <div>
                  <dt>解锁内容</dt>
                  <dd>{subject.resourceCount} 个资源</dd>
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

              <CouponSelectButton
                coupons={couponData?.items}
                availableCount={couponData?.availableCount}
                totalCount={couponData?.totalCount}
                loading={couponLoading}
                errorMessage={couponError}
                selected={selectedCoupon}
                onClick={() => setCouponPickerOpen(true)}
              />

              <p className="checkout__notice">提交后生成订单，支付成功后解锁组合包内全部资源。</p>
              {error ? <p className="checkout__error" role="alert">{error}</p> : null}
              <button type="button" className="checkout__primary" onClick={onSubmit} disabled={loading}>
                {loading ? '提交中…' : '提交订单'}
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
                  <dt>应付</dt>
                  <dd><Price amount={basePrice} size="lg" /></dd>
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
              </dl>

              {maxCheckInCoins > 0 ? (
                <p className="checkout__notice">
                  签到币余额 {formatStarAmount(Number(checkInCoinBalance ?? 0))}，本单最多可抵扣 {formatStarAmount(maxCheckInCoins)} 签到币；剩余金额使用星币余额支付。
                </p>
              ) : null}

              <p className="checkout__notice">支付成功后在当前页直接解锁组合包内全部资源。</p>
              {error ? <p className="checkout__error" role="alert">{error}</p> : null}
              <button type="button" className="checkout__primary" onClick={onPay} disabled={paying}>
                {paying ? '处理中…' : paymentError ? '重试支付' : '确认支付'}
              </button>
              {order?.orderNo && appliedCheckInCoins <= 0 && basePrice > 0 ? (
                <OnlinePaymentLink
                  orderNo={order.orderNo}
                  orderType="Resource"
                  className="checkout__online-pay"
                />
              ) : null}
              <button type="button" className="checkout__text" onClick={onClose}>稍后支付</button>
            </>
          ) : null}

          {step === 'success' ? (
            <>
              <p className="checkout__success" role="status">{successMessage || '支付成功，组合包已解锁'}</p>
              <dl className="checkout__facts">
                <div>
                  <dt>订单号</dt>
                  <dd className="checkout__mono">{order?.orderNo ?? '—'}</dd>
                </div>
                <div>
                  <dt>已支付</dt>
                  <dd><Price amount={basePrice} size="lg" /></dd>
                </div>
              </dl>
              <p className="checkout__notice">组合包内资源已进入已购，可从个人中心或已购页面查看交付。</p>
              <Link className="checkout__primary" to="/library" onClick={onClose}>去已购查看</Link>
              <button type="button" className="checkout__text" onClick={onClose}>继续浏览</button>
            </>
          ) : null}
        </div>
      </BottomSheet>

      <CouponPickerSheet
        open={couponPickerOpen}
        coupons={couponData?.items}
        availableCount={couponData?.availableCount}
        loading={couponLoading}
        errorMessage={couponError}
        selectedCode={selectedCouponCode}
        onSelect={(coupon) => {
          onSelectCoupon?.(coupon);
          setCouponPickerOpen(false);
        }}
        onClose={() => setCouponPickerOpen(false)}
      />
    </>
  );
}
