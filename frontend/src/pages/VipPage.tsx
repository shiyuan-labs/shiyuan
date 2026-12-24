import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createMembershipOrder, fetchMembershipPaymentChannels, fetchMembershipPlans, payMembershipOrder } from '../entities/membership/api';
import type { MembershipOrder, MembershipPlan, PaymentChannel } from '../entities/membership/types';
import { fetchAccountSummary } from '../entities/account/api';
import { createApiError } from '../shared/api/http';
import { formatPriceAsStars } from '../shared/format/stars';
import { formatDateTime } from '../shared/format/date';
import { getUserSession } from '../features/auth/authStore';
import { MembershipPurchaseSheet } from '../features/purchase/MembershipPurchaseSheet';
import { useCheckoutCoupons } from '../features/coupons/useCheckoutCoupons';
import { useLocationConsentGate } from '../features/privacy/useLocationConsentGate';
import { syncOrderLocation } from '../features/purchase/orderApi';
import type { CheckoutCoupon } from '../entities/coupon/api';
import { createClientRequestId } from '../features/purchase/clientRequestId';
import { buildOrderClientMeta } from '../features/purchase/orderClientMeta';
import { fetchOrderStatus } from '../features/purchase/orderApi';
import { Button } from '../shared/ui/Button';
import { Card } from '../shared/ui/Card';
import { PageState } from '../shared/ui/PageState';
import { StatusTag } from '../shared/ui/StatusTag';
import { PaymentSheet } from '../widgets/PaymentSheet';
import { useVipPageConfig } from '../entities/pageConfig/pageConfigHooks';
import './VipPage.css';
import '../shared/styles/market-pages.css';

type VipPageState = {
  plans: MembershipPlan[];
  channels: PaymentChannel[];
  loading: boolean;
  errorMessage: string;
  channelErrorMessage: string;
};



const membershipPaymentNotice = '请确认订单信息，支付成功后将跳转个人中心查看会员状态。';

function formatDuration(plan: MembershipPlan) {
  if (plan.isLifetime) {
    return '永久有效';
  }

  if (plan.durationDays >= 365 && plan.durationDays % 365 === 0) {
    return `${plan.durationDays / 365} 年有效`;
  }

  if (plan.durationDays >= 30 && plan.durationDays % 30 === 0) {
    return `${plan.durationDays / 30} 个月有效`;
  }

  return `${plan.durationDays} 天有效`;
}

function formatDiscountCopy(rate: number) {
  const percent = Math.round(rate * 100);
  const discount = ((1 - rate) * 10).toFixed(1).replace(/\.0$/, '');
  return `最高减免 ${percent}%（约 ${discount} 折）`;
}

function isRecommendedPlan(plan: MembershipPlan) {
  const badge = plan.badge?.toLowerCase() ?? '';
  const name = plan.name.toLowerCase();
  const slug = plan.slug.toLowerCase();
  return badge.includes('推荐') || badge.includes('recommend') || name.includes('年') || slug.includes('year');
}

function isPaymentSucceeded(result: { paid?: boolean; status?: string }) {
  const status = result.status?.toLowerCase();
  if (result.paid === false || status === 'failed' || status === 'canceled' || status === 'cancelled') {
    return false;
  }

  return result.paid === true || status === 'paid' || status === 'success';
}

export default function VipPage() {
  const navigate = useNavigate();
  const config = useVipPageConfig();
  const [state, setState] = useState<VipPageState>({ plans: [], channels: [], loading: true, errorMessage: '', channelErrorMessage: '' });
  const [selectedCouponCode, setSelectedCouponCode] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<MembershipPlan | null>(null);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [order, setOrder] = useState<MembershipOrder | null>(null);
  const orderRequestIdRef = useRef<string | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [checkInCoinBalance, setCheckInCoinBalance] = useState(0);
  const [checkInCoinAmount, setCheckInCoinAmount] = useState(0);
  const [membership, setMembership] = useState<{ active?: boolean; isLifetime?: boolean; planName?: string; expiresAt?: string } | null>(null);

  useEffect(() => {
    fetchAccountSummary().then(data => {
      setMembership(data.membership ? { ...data.membership } : null);
      setCheckInCoinBalance(data.wallet?.checkInCoinBalance ?? 0);
    }).catch(() => {});
  }, []);

  const isLifetimeActive = membership?.active && membership?.isLifetime;
  const currentPlan = state.plans.find((plan) => plan.name === membership?.planName);
  const lifetimePlan = state.plans.find((plan) => plan.isLifetime);
  const maxDiscountRate = state.plans.reduce((max, plan) => Math.max(max, plan.discountRate > 0 && plan.discountRate <= 1 ? plan.discountRate : 0), 0);
  const hasYipayChannels = state.channels.some((channel) =>
    channel.isActive && channel.provider.toLowerCase() === 'yipay');
  const lifetimeDiscountText = lifetimePlan && lifetimePlan.discountRate > 0
    ? `；其它资源${formatDiscountCopy(lifetimePlan.discountRate)}`
    : '';
  const { ensureLocationConsent, locationConsentDialog } = useLocationConsentGate();
  const checkoutCoupons = useCheckoutCoupons({
    orderType: 'Membership',
    planId: selectedPlan?.id,
    enabled: purchaseOpen && Boolean(selectedPlan?.id),
  });

  function handleSelectCoupon(coupon?: CheckoutCoupon) {
    setSelectedCouponCode(coupon?.code ?? '');
  }

  function planActionLabel(plan: MembershipPlan) {
    if (isLifetimeActive) return '已开通终身会员';
    if (!membership?.active || !currentPlan) return config.ctaButton1Text;
    if (plan.id === currentPlan.id) return '续费';
    if (plan.price > currentPlan.price) return '升级';
    return '降级（到期生效）';
  }

  useEffect(() => {
    let active = true;
    fetchMembershipPlans()
      .then(async (plans) => {
        let channels: PaymentChannel[] = [];
        let channelErrorMessage = '';
        try {
          channels = await fetchMembershipPaymentChannels();
        } catch {
          channelErrorMessage = '支付方式加载失败，可继续浏览套餐并稍后重试';
        }

        if (active) {
          setState({ plans, channels, loading: false, errorMessage: '', channelErrorMessage });
        }
      })
      .catch(() => {
        if (active) {
          setState({ plans: [], channels: [], loading: false, errorMessage: '会员信息加载失败，请稍后重试', channelErrorMessage: '' });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const paymentAmountText = useMemo(() => {
    if (typeof order?.payableAmount === 'number') {
      return formatPriceAsStars(order.payableAmount);
    }

    return formatPriceAsStars(selectedPlan?.price);
  }, [order, selectedPlan]);

  function openPurchase(plan: MembershipPlan) {
    if (isLifetimeActive) return;
    if (!getUserSession()) {
      navigate('/login?redirect=/vip');
      return;
    }
    setSelectedPlan(plan);
    setOrder(null);
    orderRequestIdRef.current = createClientRequestId();
    setOrderError('');
    setPaymentError('');
    setSelectedCouponCode('');
    setPurchaseOpen(true);
  }

  async function handleSubmitOrder() {
    if (!selectedPlan || orderLoading || isLifetimeActive) {
      return;
    }

    await ensureLocationConsent();
    setOrderLoading(true);
    setOrderError('');
    try {
      const clientMeta = await buildOrderClientMeta();
      const nextOrder = await createMembershipOrder({
        planId: selectedPlan.id,
        ...(selectedCouponCode ? { couponCode: selectedCouponCode } : {}),
        ...clientMeta,
        clientRequestId: orderRequestIdRef.current ??= createClientRequestId(),
      });
      setOrder(nextOrder);
      setCheckInCoinAmount(0);
      void syncOrderLocation(nextOrder.orderNo);
      setPurchaseOpen(false);
      setPaymentOpen(true);
    } catch (error: unknown) {
      setOrderError(createApiError(error).message);
    } finally {
      setOrderLoading(false);
    }
  }

  async function handleConfirmPayment() {
    if (!order?.orderNo || payLoading) {
      return;
    }

    setPayLoading(true);
    setPaymentError('');
    try {
      const result = checkInCoinAmount > 0
        ? await payMembershipOrder(order.orderNo, checkInCoinAmount)
        : await payMembershipOrder(order.orderNo);
      if (result.orderNo && result.orderNo !== order.orderNo) {
        setPaymentError('支付结果订单不一致，请刷新后重试');
        return;
      }

      if (!isPaymentSucceeded(result)) {
        setPaymentError('支付失败，请确认后重试');
        return;
      }

      setPaymentOpen(false);
      orderRequestIdRef.current = null;
      navigate('/dashboard?tab=membership');
    } catch (error: unknown) {
      // Network/timeout: the membership may already be active.
      try {
        const status = await fetchOrderStatus(order.orderNo);
        if (status.status === 'Paid') {
          setPaymentOpen(false);
          orderRequestIdRef.current = null;
          navigate('/dashboard?tab=membership');
          return;
        }
      } catch {
        // Keep the original error below.
      }
      setPaymentError(createApiError(error).message);
    } finally {
      setPayLoading(false);
    }
  }

  if (state.loading) {
    return <PageState variant="loading" title={config.loadingText} description="正在获取会员套餐与支付方式" />;
  }

  if (state.errorMessage) {
    return <PageState variant="error" title={config.errorText} description={state.errorMessage} />;
  }

  return (
    <main className="vip-page">
      <section className="vip-hero" aria-labelledby="vip-page-title">
        <p className="vip-hero__eyebrow">拾源会员</p>
        <h1 id="vip-page-title">会员规则先写清楚</h1>
        <p className="vip-hero__subtitle">
          体验/包月/终身均享会员折扣{maxDiscountRate > 0 ? `，当前最高减免 ${Math.round(maxDiscountRate * 100)}%` : ''}；终身会员每日可免费领取 2 个 VIP 专区资源，每月最多 8 个，每月 1 日重置额度。
        </p>
        <p className="vip-hero__description">终身 VIP 不是全站免费；寄售商品不参与任何会员优惠。所有交付都从已购订单进入。</p>
      </section>

      <section className="vip-section" aria-label="会员权益">
        <div className="vip-section__header">
          <h2>{config.section1Title}</h2>
          <p>先看规则，再看套餐。</p>
        </div>
        <dl className="vip-rules">
          <div>
            <dt>会员折扣</dt>
            <dd>体验/包月/终身均按套餐卡标注的最高减免比例计算；后台会员价是最低成交价，计算价低于它时按会员价成交。</dd>
          </div>
          <div>
            <dt>终身专区</dt>
            <dd>只有终身 VIP 可以 0 元领取 VIP 专区资源；每日限免费领取 2 个，每月最多 8 个，每月 1 日重置额度。领取后生成订单并进入已购。</dd>
          </div>
          <div>
            <dt>寄售除外</dt>
            <dd>寄售商品不参与会员折扣、会员价下限和免费领取，始终按寄售价。</dd>
          </div>
          <div>
            <dt>交付规则</dt>
            <dd>购买或领取成功后才生成交付凭证；未购买/未领取不显示网盘链接。</dd>
          </div>
        </dl>
      </section>

      <section className="vip-section" aria-label="会员套餐">
        <div className="vip-section__header">
          <h2>{config.section2Title}</h2>
          <p>费用从星币余额支付；终身 VIP 每日可免费领取 2 个 VIP 专区资源，每月最多 8 个，每月 1 日重置额度{lifetimeDiscountText}。</p>
        </div>
        {state.channelErrorMessage ? <p className="vip-page__warning" role="status">{state.channelErrorMessage}</p> : null}

        {isLifetimeActive ? (
          <p className="vip-page__lifetime-note" role="status">已开通终身会员，无需重复购买</p>
        ) : membership?.active ? (
          <p className="vip-page__lifetime-note" role="status">
            当前会员：{membership.planName || '会员'}
            {membership.expiresAt ? ` · 到期 ${formatDateTime(membership.expiresAt)}` : ' · 永久有效'}
          </p>
        ) : null}

        <div className="vip-plan-grid">
          {state.plans.map((plan) => {
            const recommended = isRecommendedPlan(plan);
            return (
              <Card
                key={plan.id}
                as="article"
                data-testid={`membership-plan-${plan.slug}`}
                className={[
                  'membership-plan-card',
                  recommended ? 'membership-plan-card--recommended membership-plan-card--gold-border' : '',
                ].filter(Boolean).join(' ')}
              >
                <div className="membership-plan-card__header">
                  <div>
                    <h3>{plan.name}</h3>
                    <p>{formatDuration(plan)}</p>
                  </div>
                  {recommended ? <StatusTag variant="member">{plan.badge || '推荐'}</StatusTag> : plan.badge ? <StatusTag>{plan.badge}</StatusTag> : null}
                </div>
                <strong className="membership-plan-card__price">{formatPriceAsStars(plan.price)}</strong>
                {plan.isLifetime ? (
                  <p className="membership-plan-card__discount">
                    VIP 专区每日免费领取 2 个（每月最多 8 个）
                    {plan.discountRate > 0 ? ` · 其它资源${formatDiscountCopy(plan.discountRate)}` : ''}
                  </p>
                ) : plan.discountRate > 0 ? (
                  <p className="membership-plan-card__discount">会员{formatDiscountCopy(plan.discountRate)}</p>
                ) : null}
                {plan.description ? <p className="membership-plan-card__description">{plan.description}</p> : null}
                <Button
                  type="button"
                  variant={recommended ? 'member' : 'primary'}
                  onClick={() => openPurchase(plan)}
                  disabled={isLifetimeActive}
                >
                  {planActionLabel(plan)}
                </Button>
              </Card>
            );
          })}
        </div>
      </section>

      <MembershipPurchaseSheet
        open={purchaseOpen}
        plan={selectedPlan}
        channels={state.channels}
        couponData={checkoutCoupons.data}
        couponLoading={checkoutCoupons.loading}
        couponError={checkoutCoupons.error}
        selectedCouponCode={selectedCouponCode}
        onSelectCoupon={handleSelectCoupon}
        loading={orderLoading}
        errorMessage={orderError}
        onSubmit={handleSubmitOrder}
        onClose={() => {
          setPurchaseOpen(false);
          setOrderError('');
        }}
      />

      <PaymentSheet
        open={paymentOpen}
        orderNo={order?.orderNo}
        amountText={paymentAmountText}
        payableAmount={order?.payableAmount ?? selectedPlan?.price ?? 0}
        checkInCoinBalance={checkInCoinBalance}
        checkInCoinAmount={checkInCoinAmount}
        onCheckInCoinAmountChange={setCheckInCoinAmount}
        notice={membershipPaymentNotice}
        loading={payLoading}
        errorMessage={paymentError}
        onlinePayUrl={hasYipayChannels && order?.orderNo && (order.payableAmount ?? 0) > 0
          ? `/pay/${encodeURIComponent(order.orderNo)}`
          : undefined}
        orderType="Membership"
        onConfirm={handleConfirmPayment}
        onClose={() => {
          setPaymentOpen(false);
          setPaymentError('');
        }}
      />
      {locationConsentDialog}
    </main>
  );
}
