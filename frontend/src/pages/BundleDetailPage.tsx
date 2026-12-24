import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { createBundleOrder, fetchBundleDetail, payBundleOrder, type BundleDetailPayload, type BundleOrder, type CreateBundleOrderInput } from '../entities/bundle/api';
import { createClientRequestId } from '../features/purchase/clientRequestId';
import { buildOrderClientMeta } from '../features/purchase/orderClientMeta';
import { fetchOrderStatus, syncOrderLocation } from '../features/purchase/orderApi';
import { hasUserSession } from '../features/auth/authStore';
import { createApiError } from '../shared/api/http';
import { Button } from '../shared/ui/Button';
import { Card } from '../shared/ui/Card';
import { PageState } from '../shared/ui/PageState';
import { StickyActionBar } from '../shared/ui/StickyActionBar';
import { ResourceCard } from '../widgets/ResourceCard';
import { coverFallback } from '../shared/ui/ResourceCover';
import { BundleFavoriteButton } from '../features/favorite/BundleFavoriteButton';
import { formatPriceAsStars } from '../shared/format/stars';
import { useBundleDetailPageConfig } from '../entities/pageConfig/pageConfigHooks';
import { useSeo } from '../shared/seo/seoStore';
import { absoluteSeoUrl, breadcrumbList, organizationRef } from '../shared/seo/schema';
import { useCheckoutCoupons } from '../features/coupons/useCheckoutCoupons';
import { useLocationConsentGate } from '../features/privacy/useLocationConsentGate';
import type { CheckoutCoupon } from '../entities/coupon/api';
import { BundleCheckoutSheet, type BundleCheckoutStep } from '../features/purchase/BundleCheckoutSheet';
import { fetchAccountSummary } from '../entities/account/api';
import './BundlesPage.css';

type DetailState = {
  payload: BundleDetailPayload | null;
  loading: boolean;
  errorMessage: string;
  slugKey: string;
};

function bundleResourceCount(payload: BundleDetailPayload) {
  return payload.bundle.includedResourceCount ?? payload.resources.length ?? payload.bundle.resourceIds?.length ?? 0;
}

function paymentSucceeded(result: { paid?: boolean; status?: string; orderNo?: string }, expectedOrderNo: string) {
  if (result.orderNo && result.orderNo !== expectedOrderNo) return false;
  if (result.paid === false) return false;

  const status = result.status?.toLowerCase();
  if (status === 'failed' || status === 'canceled' || status === 'cancelled') return false;
  return result.paid === true || status === 'paid' || status === 'success';
}

function queryValue(params: URLSearchParams, key: string) {
  const value = params.get(key)?.trim();
  return value || undefined;
}

function bundleOrderAttribution(search: string): Omit<CreateBundleOrderInput, 'bundleId'> {
  const params = new URLSearchParams(search);
  const couponCode = queryValue(params, 'coupon') ?? queryValue(params, 'couponCode');
  return {
    ...(couponCode ? { couponCode } : {}),
  };
}

function BundleDetailPageContent() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const config = useBundleDetailPageConfig();
  const [state, setState] = useState<DetailState>({
    payload: null,
    loading: Boolean(slug),
    errorMessage: slug ? '' : config.errorLoadFailed,
    slugKey: '',
  });
  const [order, setOrder] = useState<BundleOrder | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [localPurchased, setLocalPurchased] = useState(false);
  const [purchaseComplete, setPurchaseComplete] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [checkInCoinBalance, setCheckInCoinBalance] = useState<number | null>(null);
  const [checkInCoinAmount, setCheckInCoinAmount] = useState(0);
  const [selectedCouponCode, setSelectedCouponCode] = useState('');
  const orderInFlightRef = useRef(false);
  const orderRequestIdRef = useRef<string | null>(null);
  const payInFlightRef = useRef(false);

  const isCurrentSlug = state.slugKey === (slug ?? '');
  const isLoading = Boolean(slug) && (state.loading || !isCurrentSlug);
  const payload = isCurrentSlug ? state.payload : null;
  useSeo(payload ? {
    title: payload.bundle.title,
    description: payload.bundle.summary,
    image: payload.bundle.coverImage ?? undefined,
    canonicalPath: `/bundles/${payload.bundle.slug}`,
    type: 'product',
    jsonLd: (() => {
      const url = absoluteSeoUrl(`/bundles/${payload.bundle.slug}`);
      return [
        {
          '@type': 'Product',
          name: payload.bundle.title,
          description: payload.bundle.summary || payload.bundle.description || payload.bundle.title,
          image: payload.bundle.coverImage ? [absoluteSeoUrl(payload.bundle.coverImage)] : undefined,
          url,
          sku: `bundle-${payload.bundle.id}`,
          brand: { '@type': 'Brand', name: '拾源 SRC.BEST' },
          offers: {
            '@type': 'Offer',
            price: payload.bundle.currentPrice,
            priceCurrency: 'CNY',
            availability: 'https://schema.org/InStock',
            url,
            seller: organizationRef(),
          },
        },
        breadcrumbList([
          { name: '首页', path: '/' },
          { name: '组合包', path: '/bundles' },
          { name: payload.bundle.title, path: `/bundles/${payload.bundle.slug}` },
        ]),
      ];
    })(),
  } : null);
  const errorMessage = isCurrentSlug ? state.errorMessage : '';
  const bundle = payload?.bundle ?? null;
  const purchased = Boolean(bundle?.purchased || localPurchased);
  const partiallyPurchased = Boolean((payload?.hasPurchasedResource || bundle?.hasPurchasedResource) && !purchased);
  const ownedCount = bundle?.ownedResourceCount ?? 0;
  const vipFreeCount = bundle?.vipFreeResourceCount ?? 0;
  const chargeableCount = bundle?.chargeableResourceCount
    ?? (partiallyPurchased ? bundle?.remainingResourceCount ?? 0 : 0);
  const hasVipFreeDeduction = Boolean(!purchased && vipFreeCount > 0);
  const hasDeduction = Boolean(!purchased && (ownedCount > 0 || vipFreeCount > 0));
  const vipClaimQuota = payload?.vipClaimQuota;
  const fullyFreeClaim = Boolean(!purchased && hasVipFreeDeduction && chargeableCount === 0);
  const freeClaimBlocked = Boolean(
    fullyFreeClaim
    && vipClaimQuota
    && (vipClaimQuota.monthlyRemaining <= 0 || vipClaimQuota.dailyRemaining <= 0),
  );
  const freeClaimBlockedLabel = vipClaimQuota?.monthlyRemaining === 0 ? '下月1日可领' : '明日可领';
  const payablePrice = hasDeduction && typeof bundle?.remainingPrice === 'number'
    ? bundle.remainingPrice
    : bundle?.currentPrice;
  const payableLabel = partiallyPurchased ? '剩余补差价' : '会员抵扣后应付';
  const checkoutStep: BundleCheckoutStep = purchaseComplete ? 'success' : order ? 'payment' : 'confirm';
  const { ensureLocationConsent, locationConsentDialog } = useLocationConsentGate();
  const checkoutCoupons = useCheckoutCoupons({
    orderType: 'Resource',
    bundleId: bundle?.id,
    enabled: Boolean(bundle?.id) && checkoutOpen && !purchased && !order,
  });
  const selectedCoupon = checkoutCoupons.data?.items.find((coupon) => coupon.code === selectedCouponCode) ?? null;
  const couponPayable = selectedCoupon?.available ? selectedCoupon.payableAmount : payablePrice;

  function handleSelectCoupon(coupon?: CheckoutCoupon) {
    setSelectedCouponCode(coupon?.code ?? '');
  }

  useEffect(() => {
    if (!checkoutOpen || (balance !== null && checkInCoinBalance !== null)) return;
    let active = true;
    fetchAccountSummary()
      .then((summary) => {
        if (active) {
          setBalance(summary.wallet?.starBalance ?? null);
          setCheckInCoinBalance(summary.wallet?.checkInCoinBalance ?? null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [checkoutOpen, balance, checkInCoinBalance]);
  const noteParts = [
    ownedCount > 0 ? `${ownedCount} 个资源已购` : '',
    hasVipFreeDeduction
      ? `${vipFreeCount} 个资源会员免费，已抵扣 ${formatPriceAsStars(bundle?.vipFreeDeductedAmount)}`
      : '',
    chargeableCount > 0
      ? `剩余 ${chargeableCount} 个资源需${ownedCount > 0 ? '补差价' : '支付'} ${formatPriceAsStars(bundle?.remainingPrice)}`
      : hasVipFreeDeduction
        ? '无需支付，可直接领取'
        : '',
  ].filter(Boolean);

  useEffect(() => {
    if (!slug) return;

    let active = true;

    fetchBundleDetail(slug)
      .then((payload) => {
        if (active) setState({ payload, loading: false, errorMessage: '', slugKey: slug });
      })
      .catch(() => {
        if (active) setState({ payload: null, loading: false, errorMessage: config.errorLoadFailed, slugKey: slug });
      });

    return () => {
      active = false;
    };
  }, [slug]);

  function handlePurchase() {
    if (!bundle || purchased || freeClaimBlocked || orderLoading || orderInFlightRef.current) return;

    if (!hasUserSession()) {
      navigate(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }

    setOrderError('');
    setPaymentError('');
    setSuccessMessage('');

    if (order?.orderNo) {
      setCheckoutOpen(true);
      return;
    }

    setPurchaseComplete(false);
    setSelectedCouponCode('');
    orderRequestIdRef.current = createClientRequestId();
    setOrder(null);
    setCheckoutOpen(true);
  }

  async function handleSubmitOrder() {
    if (!bundle || orderLoading || orderInFlightRef.current) return;

    orderInFlightRef.current = true;
    setOrderLoading(true);
    setOrderError('');
    setPaymentError('');
    setSuccessMessage('');
    try {
      await ensureLocationConsent();
      setCheckInCoinAmount(0);
      const clientMeta = await buildOrderClientMeta();
      const nextOrder = await createBundleOrder({
        bundleId: bundle.id,
        ...bundleOrderAttribution(location.search),
        ...clientMeta,
        ...(selectedCouponCode ? { couponCode: selectedCouponCode } : {}),
        clientRequestId: orderRequestIdRef.current ??= createClientRequestId(),
      });
      setOrder(nextOrder);
      void syncOrderLocation(nextOrder.orderNo);
    } catch (error: unknown) {
      const apiError = createApiError(error);
      setOrderError(apiError.status ? apiError.message : config.errorOrderFailed);
    } finally {
      orderInFlightRef.current = false;
      setOrderLoading(false);
    }
  }

  async function finishBundlePurchase() {
    setLocalPurchased(true);
    setPurchaseComplete(true);
    setSelectedCouponCode('');
    orderRequestIdRef.current = null;
    if (partiallyPurchased) {
      try {
        const refreshed = await fetchBundleDetail(slug ?? '');
        setState({ payload: refreshed, loading: false, errorMessage: '', slugKey: slug ?? '' });
        setSuccessMessage(refreshed.bundle.purchased ? config.successUnlocked : '支付成功，剩余资源已解锁');
      } catch {
        setSuccessMessage('支付成功，剩余资源已解锁');
      }
    } else {
      setLocalPurchased(true);
      setSuccessMessage(config.successUnlocked);
    }
  }

  function closeCheckout() {
    setCheckoutOpen(false);
    setOrderError('');
    setPaymentError('');
    if (purchaseComplete) {
      setPurchaseComplete(false);
      setOrder(null);
      setSelectedCouponCode('');
    }
  }

  async function handleConfirmPayment() {
    if (!order?.orderNo || payLoading || payInFlightRef.current) return;

    const orderNo = order.orderNo;
    payInFlightRef.current = true;
    setPayLoading(true);
    setPaymentError('');
    try {
      const result = checkInCoinAmount > 0
        ? await payBundleOrder(orderNo, checkInCoinAmount)
        : await payBundleOrder(orderNo);
      if (!paymentSucceeded(result, orderNo)) {
        setPaymentError(config.errorPaymentFailed);
        return;
      }
      await finishBundlePurchase();
    } catch (error: unknown) {
      // Network/timeout: query the order before declaring failure.
      try {
        const status = await fetchOrderStatus(orderNo);
        if (status.status === 'Paid') {
          await finishBundlePurchase();
          return;
        }
      } catch {
        // Keep the original error below.
      }
      const apiError = createApiError(error);
      setPaymentError(apiError.status ? apiError.message : config.errorPaymentFailed);
    } finally {
      payInFlightRef.current = false;
      setPayLoading(false);
    }
  }

  if (isLoading) {
    return <PageState variant="loading" title={config.loadingTitle} description={config.loadingDescription} />;
  }

  if (errorMessage || !payload || !bundle) {
    return <PageState variant="error" title={config.errorTitle} description={errorMessage || config.errorDescription} />;
  }

  const resourceCount = bundleResourceCount(payload);
  const summaryActionLabel = freeClaimBlocked
    ? freeClaimBlockedLabel
    : partiallyPurchased
      ? '立即补差价'
      : hasVipFreeDeduction && chargeableCount === 0
        ? '0 星币领取'
        : hasVipFreeDeduction
          ? '会员抵扣后购买'
          : '立即购买组合包';

  return (
    <main className="bundles-page bundles-page--detail">
      <Link className="bundles-page__back" to="/bundles">{config.backLinkText}</Link>

      {successMessage && !checkoutOpen ? <p className="bundles-page__success" role="status">{successMessage}</p> : null}
      {orderError ? <p className="bundles-page__state" role="alert">{orderError}</p> : null}

      <section className="bundles-page__product" aria-labelledby="bundle-detail-title">
        <div
          className="bundles-page__product-media"
          style={{ backgroundImage: `url(${coverFallback('组合包')})` }}
        >
          {bundle.coverImage ? (
            <img
              src={bundle.coverImage}
              alt=""
              className="bundles-page__product-cover"
              decoding="async"
              onError={(event) => {
                event.currentTarget.onerror = null;
                event.currentTarget.src = '/covers/bundle.jpg';
              }}
            />
          ) : null}
          <div className="bundles-page__product-badges">
            {bundle.isFeatured ? <span className="bundles-page__badge bundles-page__badge--featured">Featured</span> : null}
            {bundle.badge ? <span className="bundles-page__badge">{bundle.badge}</span> : null}
            {purchased ? <span className="bundles-page__badge bundles-page__badge--owned">{config.tagUnlocked}</span> : null}
          </div>
        </div>

        <div className="bundles-page__product-info">
          <div className="bundles-page__product-top">
            <div className="bundles-page__badges" aria-label="组合包标签">
              <span className="bundles-page__badge">组合包</span>
              <span className="bundles-page__badge">{resourceCount} 个资源打包</span>
            </div>
            <BundleFavoriteButton bundleId={bundle.id} initiallyFavorited={Boolean(bundle.favorite)} />
          </div>

          <h1 id="bundle-detail-title">{bundle.title}</h1>
          {bundle.summary ? <p className="bundles-page__summary">{bundle.summary}</p> : null}

          <div className="bundles-page__price-stage">
            <strong>{formatPriceAsStars(couponPayable)}</strong>
          </div>

          {hasDeduction ? (
            <p className="bundles-page__partial-note" role="status">
              组合包内 {noteParts.join('，')}。
            </p>
          ) : null}

          <dl className="bundles-page__metrics bundles-page__metrics--detail" aria-label="组合包信息">
            <div>
              <dt>{config.labelResourceCount}</dt>
              <dd>{config.resourceCountFormat.replace('{count}', String(resourceCount))}</dd>
            </div>
            {typeof bundle.savingsAmount === 'number' && bundle.savingsAmount > 0 ? (
              <div>
                <dt>{config.labelSavings}</dt>
                <dd>{formatPriceAsStars(bundle.savingsAmount)}</dd>
              </div>
            ) : null}
            {bundle.currentPrice !== bundle.price ? (
              <div>
                <dt>{config.labelBundlePrice}</dt>
                <dd>{formatPriceAsStars(bundle.price)}</dd>
              </div>
            ) : null}
            {hasDeduction ? (
              <div>
                <dt>{config.labelCurrentPrice}</dt>
                <dd>{formatPriceAsStars(bundle.currentPrice)}</dd>
              </div>
            ) : null}
            {hasVipFreeDeduction && typeof bundle.vipFreeDeductedAmount === 'number' ? (
              <div>
                <dt>会员免费抵扣</dt>
                <dd>-{formatPriceAsStars(bundle.vipFreeDeductedAmount)}</dd>
              </div>
            ) : null}
          </dl>

          <div className="bundles-page__buy">
            {purchased ? (
              <span className="bundles-page__buy-owned">{config.tagUnlocked}</span>
            ) : (
              <Button type="button" onClick={handlePurchase} disabled={orderLoading || freeClaimBlocked}>
                {orderLoading ? config.ctaSubmitting : summaryActionLabel}
              </Button>
            )}
            <span>支付后自动解锁组合包内全部资源</span>
          </div>
        </div>
      </section>

      <Card as="article" className="bundles-page__description">
        <h2>组合包说明</h2>
        <p>{bundle.description || bundle.summary || config.emptyDescription}</p>
        <p className="bundles-page__rule">
          终身VIP购买组合包时，包内会员免费资源按价格权重抵扣；含寄售资源的组合包不参与会员价。终身会员每日可免费领取 2 个资源，每月最多 8 个，每月 1 日重置额度；组合包内多个会员免费资源按个数计入额度。
        </p>
      </Card>

      <section className="bundles-page__resources" id="bundle-resources" aria-labelledby="bundle-resources-title">
        <div className="bundles-page__resources-head">
          <h2 id="bundle-resources-title">{config.sectionResources}</h2>
          <span>共 {resourceCount} 个</span>
        </div>
        {payload.resources.length > 0 ? (
          <ul className="bundles-page__resource-list" aria-label="包含资源">
            {payload.resources.map((resource) => (
              <li key={resource.id}>
                <ResourceCard resource={resource} variant="market" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="bundles-page__state">{config.emptyResources}</p>
        )}
      </section>

      <StickyActionBar className="bundles-page__cta" role="region" aria-label="组合包购买操作">
        <div className="bundles-page__cta-price">
          <span>{hasDeduction ? payableLabel : config.labelCurrentPrice}</span>
          <strong>{formatPriceAsStars(couponPayable)}</strong>
        </div>
        {purchased ? (
          <div className="bundles-page__owned-actions">
            <span>{config.tagUnlocked}</span>
            <Link to="/library">去已购查看</Link>
          </div>
        ) : (
          <Button type="button" onClick={handlePurchase} disabled={orderLoading || freeClaimBlocked}>
            {orderLoading
              ? config.ctaSubmitting
              : freeClaimBlocked
                ? freeClaimBlockedLabel
                : partiallyPurchased
                  ? '补差价购买剩余资源'
                  : hasVipFreeDeduction && chargeableCount === 0
                    ? '0 星币领取组合包'
                    : hasVipFreeDeduction
                      ? '会员抵扣后购买剩余资源'
                      : bundle.ctaText || config.ctaBuyNow}
          </Button>
        )}
      </StickyActionBar>

      <BundleCheckoutSheet
        open={checkoutOpen}
        step={checkoutStep}
        subject={{
          title: bundle.title,
          summary: bundle.summary,
          coverImage: bundle.coverImage ?? undefined,
          badge: bundle.badge ?? undefined,
          price: payablePrice ?? bundle.currentPrice ?? bundle.price,
          resourceCount,
        }}
        order={order}
        balance={balance}
        checkInCoinBalance={checkInCoinBalance}
        checkInCoinAmount={checkInCoinAmount}
        onCheckInCoinAmountChange={setCheckInCoinAmount}
        loading={orderLoading}
        paying={payLoading}
        errorMessage={orderError}
        paymentError={paymentError}
        successMessage={successMessage}
        couponData={checkoutCoupons.data}
        couponLoading={checkoutCoupons.loading}
        couponError={checkoutCoupons.error}
        selectedCouponCode={selectedCouponCode}
        onSelectCoupon={handleSelectCoupon}
        onSubmit={handleSubmitOrder}
        onPay={handleConfirmPayment}
        onClose={closeCheckout}
      />
      {locationConsentDialog}
    </main>
  );
}

export default function BundleDetailPage() {
  const { slug } = useParams();
  return <BundleDetailPageContent key={slug ?? ''} />;
}
