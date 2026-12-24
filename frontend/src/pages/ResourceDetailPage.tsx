import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { fetchResourceDetail } from '../entities/resource/detailApi';
import type { ResourceDetail, ResourceDetailPayload } from '../entities/resource/detailApi';
import { CommentForm } from '../features/comments/CommentForm';
import { ImageLightbox } from '../features/gallery/ImageLightbox';
import { CommentList } from '../features/comments/CommentList';
import { FavoriteButton } from '../features/favorite/FavoriteButton';
import { createResourceOrder, fetchOrderStatus, openResourceDelivery, payResourceOrder, requestResourceDeliveryReissue, syncOrderLocation } from '../features/purchase/orderApi';
import type { ResourceDelivery, ResourceOrder } from '../features/purchase/orderApi';
import { getResourceCta } from '../features/purchase/getResourceCta';
import { ResourceCheckoutSheet } from '../features/purchase/ResourceCheckoutSheet';
import { useCheckoutCoupons } from '../features/coupons/useCheckoutCoupons';
import { useLocationConsentGate } from '../features/privacy/useLocationConsentGate';
import type { CheckoutCoupon } from '../entities/coupon/api';
import { createClientRequestId } from '../features/purchase/clientRequestId';
import { buildOrderClientMeta } from '../features/purchase/orderClientMeta';
import { fetchAccountSummary } from '../entities/account/api';
import { hasUserSession } from '../features/auth/authStore';

import { Button } from '../shared/ui/Button';
import { Card } from '../shared/ui/Card';
import { PageState } from '../shared/ui/PageState';
import { StatusTag } from '../shared/ui/StatusTag';
import { StickyActionBar } from '../shared/ui/StickyActionBar';
import { PricePair } from '../shared/ui/PricePair';
import { MemberPriceTierTooltip } from '../features/membership/MemberPriceTierTooltip';
import { useMembershipPlans } from '../entities/membership/useMembershipPlans';
import { buildMembershipTierPrices, lowestMembershipTierPrice } from '../entities/membership/pricing';
import { useViewerIsVip } from '../features/auth/useViewerIsVip';
import { formatPriceAsStars } from '../shared/format/stars';
import { formatDateTime } from '../shared/format/date';
import { createApiError } from '../shared/api/http';
import { ResourceCard } from '../widgets/ResourceCard';
import { coverFallback } from '../shared/ui/ResourceCover';
import { useResourceDetailPageConfig } from '../entities/pageConfig/pageConfigHooks';
import { useSeo } from '../shared/seo/seoStore';
import { absoluteSeoUrl, breadcrumbList, organizationRef } from '../shared/seo/schema';
import './ResourceDetailPage.css';

type DetailState = {
  payload?: ResourceDetailPayload;
  loading: boolean;
  errorMessage: string;
};

function isLoggedIn() {
  return hasUserSession();
}

function getStockStatus(resource: ResourceDetail) {
  return resource.inventory?.available === 0 ? 'outOfStock' : 'inStock';
}

function resourceListReturnPath(state: unknown) {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && (from === '/resources' || from.startsWith('/resources?'))
    ? from
    : '/resources';
}

function memberPriceDisplay(
  resource: ResourceDetail,
  isMemberViewer = false,
  lowestMemberPrice?: number | null,
) {
  if (resource.vipFree || resource.price <= 0) {
    return '免费';
  }
  if (resource.isConsignment) {
    return '不参与';
  }
  if (isMemberViewer) {
    const currentPrice = resource.currentPrice ?? resource.memberPrice;
    if (typeof currentPrice === 'number') {
      return currentPrice <= 0 ? '免费' : formatPriceAsStars(currentPrice);
    }
    return '—';
  }
  const effectiveMemberPrice = lowestMemberPrice ?? resource.memberPrice;
  if (typeof effectiveMemberPrice === 'number' && effectiveMemberPrice === 0) {
    return '免费';
  }
  if (typeof effectiveMemberPrice === 'number'
    && effectiveMemberPrice > 0
    && effectiveMemberPrice < resource.price) {
    return formatPriceAsStars(effectiveMemberPrice);
  }
  return '—';
}

export default function ResourceDetailPage() {
  const { slug } = useParams();

  return <ResourceDetailContent key={slug ?? 'missing-resource'} slug={slug} />;
}

type ResourceDetailContentProps = {
  slug?: string;
};

function ResourceDetailContent({ slug }: ResourceDetailContentProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const isVip = useViewerIsVip();
  const listReturnPath = resourceListReturnPath(location.state);
  const config = useResourceDetailPageConfig();
  const [detailState, setDetailState] = useState<DetailState>({ loading: true, errorMessage: '' });
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [checkInCoinBalance, setCheckInCoinBalance] = useState<number | null>(null);
  const [checkInCoinAmount, setCheckInCoinAmount] = useState(0);
  const [order, setOrder] = useState<ResourceOrder | null>(null);
  const orderRequestIdRef = useRef<string | null>(null);
  const [delivery, setDelivery] = useState<ResourceDelivery | null>(null);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [deliveryError, setDeliveryError] = useState('');
  const [localUnlocked, setLocalUnlocked] = useState(false);
  const [orderLoading, setOrderLoading] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [commentRefreshKey, setCommentRefreshKey] = useState(0);
  const [coverFailed, setCoverFailed] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [reissueLoading, setReissueLoading] = useState(false);
  const [reissueNotice, setReissueNotice] = useState('');
  const [selectedCouponCode, setSelectedCouponCode] = useState('');

  useEffect(() => {
    if (!checkoutOpen || (balance !== null && checkInCoinBalance !== null)) {
      return;
    }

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

  useEffect(() => {
    if (!slug) {
      return;
    }

    let active = true;
    fetchResourceDetail(slug)
      .then((payload) => {
        if (active) {
          setDetailState({ payload, loading: false, errorMessage: '' });
          setDelivery(null);
          setDeliveryError('');
          setDeliveryLoading(false);
          setLocalUnlocked(false);
          setCoverFailed(false);
        }
      })
      .catch(() => {
        if (active) {
          setDetailState({ loading: false, errorMessage: config.errorLoadFailed });
        }
      });

    return () => {
      active = false;
    };
  }, [slug, config.errorLoadFailed]);

  const resource = detailState.payload?.resource;
  const memberPlansQuery = useMembershipPlans(
    Boolean(resource && !isVip && !resource.isConsignment && resource.price > 0),
  );
  const memberTiers = useMemo(
    () => resource
      ? buildMembershipTierPrices(
        resource.price,
        resource.memberPrice,
        memberPlansQuery.data ?? [],
        { vipIncluded: resource.vipIncluded, consignment: resource.isConsignment },
      )
      : [],
    [resource, memberPlansQuery.data],
  );
  const lowestMemberPrice = resource
    ? lowestMembershipTierPrice(memberTiers, resource.memberPrice)
    : null;
  const detailMemberPrice = isVip
    ? (resource?.currentPrice ?? resource?.memberPrice)
    : (lowestMemberPrice ?? resource?.memberPrice);
  const detailMemberPriceKnown = Boolean(resource) && (
    isVip
      ? typeof resource?.currentPrice === 'number'
        || (typeof resource?.memberPrice === 'number' && (resource?.memberPrice ?? 0) > 0)
      : lowestMemberPrice !== null
        && (lowestMemberPrice === 0 || lowestMemberPrice < (resource?.price ?? 0))
  );
  useEffect(() => {
    if (slug && resource && resource.slug !== slug) {
      navigate(`/resources/${encodeURIComponent(resource.slug)}`, { replace: true });
    }
  }, [navigate, resource?.slug, slug]);

  useSeo(resource ? {
    title: resource.seoTitle || resource.title,
    description: resource.seoDescription || resource.summary || resource.description,
    image: resource.coverImage,
    canonicalPath: `/resources/${resource.slug}`,
    type: 'product',
    jsonLd: (() => {
      const url = absoluteSeoUrl(`/resources/${resource.slug}`);
      const product: Record<string, unknown> = {
        '@type': 'Product',
        name: resource.title,
        description: resource.seoDescription || resource.summary || resource.description || resource.title,
        url,
        sku: String(resource.id),
        brand: { '@type': 'Brand', name: '拾源 SRC.BEST' },
        offers: {
          '@type': 'Offer',
          price: resource.price,
          priceCurrency: 'CNY',
          availability: resource.inventory?.available === 0
            ? 'https://schema.org/OutOfStock'
            : 'https://schema.org/InStock',
          url,
          seller: organizationRef(),
        },
      };
      if (resource.coverImage) product.image = [absoluteSeoUrl(resource.coverImage)];
      if (typeof resource.rating?.count === 'number' && resource.rating.count > 0) {
        product.aggregateRating = {
          '@type': 'AggregateRating',
          ratingValue: resource.rating.average,
          reviewCount: resource.rating.count,
        };
      }
      const breadcrumbs = [
        { name: '首页', path: '/' },
        { name: '资源商城', path: '/resources' },
        ...(resource.category ? [{ name: resource.category.name, path: `/categories/${resource.category.slug}` }] : []),
        { name: resource.title, path: `/resources/${resource.slug}` },
      ];
      const faqItems = resource.faqItems ?? [];
      const schemas: Record<string, unknown>[] = [product, breadcrumbList(breadcrumbs)];
      if (faqItems.length > 0) {
        schemas.push({
          '@type': 'FAQPage',
          mainEntity: faqItems.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: { '@type': 'Answer', text: item.answer },
          })),
        });
      }
      return schemas;
    })(),
  } : null);
  const cta = useMemo(() => {
    if (!resource) {
      return { label: '加载中...', action: 'disabled' as const, disabled: true };
    }
    if (resource.restricted) {
      return { label: '账号封禁中，无法购买或访问交付', action: 'disabled' as const, disabled: true };
    }

    return getResourceCta({
      isLoggedIn: isLoggedIn(),
      isPurchased: Boolean(resource.purchased || localUnlocked || delivery),
      isUnlocked: Boolean(resource.unlocked || localUnlocked || delivery),
      canVipUnlock: Boolean(resource.unlockedByVip && !resource.unlocked),
      canPurchase: resource.canPurchase !== false,
      stockStatus: getStockStatus(resource),
      deliveryStatus: resource.delivery?.status,
      canSelfReissue: Boolean(resource.delivery?.canSelfReissue),
      vipClaimDailyRemaining: resource.vipClaimQuota?.dailyRemaining,
      vipClaimMonthlyRemaining: resource.vipClaimQuota?.monthlyRemaining,
    });
  }, [delivery, localUnlocked, resource]);

  const vipClaimNote = resource?.vipClaimQuota
    ? resource.vipClaimQuota.monthlyRemaining <= 0
      ? '本月终身会员免费领取额度已用完，下月 1 日重置。'
      : resource.vipClaimQuota.dailyRemaining <= 0
        ? '今日终身会员免费领取额度已用完，明日再来；每日 2 个，每月最多 8 个。'
        : `终身会员每日可免费领取 2 个资源，每月最多 8 个；今日剩余 ${resource.vipClaimQuota.dailyRemaining} 个，本月剩余 ${resource.vipClaimQuota.monthlyRemaining} 个，每月 1 日重置。`
    : '终身 VIP 可免费领取；确认后生成 0 元订单并发放交付凭证。';

  const ctaLabel = reissueLoading ? '申请提交中...' : deliveryLoading ? '交付打开中...' : cta.label;
  const deliveryStatusText = resource?.delivery
    ? resource.delivery.status === 'available'
      ? resource.delivery.graceActive
        ? '免扣期内'
        : '可查看'
      : resource.delivery.status === 'exhausted'
        ? '次数已用完'
        : resource.delivery.status === 'expired'
          ? '已过期'
          : '已停用'
    : '';

  const isVipUnlockFlow = cta.action === 'vipUnlock' || Boolean(resource?.unlockedByVip && !resource?.unlocked && !localUnlocked && !delivery);
  const isMemberViewer = isVip || isVipUnlockFlow;
  const checkoutStep = delivery ? 'delivery' : order ? 'payment' : 'confirm';
  const { ensureLocationConsent, locationConsentDialog } = useLocationConsentGate();
  const checkoutCoupons = useCheckoutCoupons({
    orderType: 'Resource',
    resourceId: resource?.id,
    enabled: checkoutOpen && !isVipUnlockFlow && checkoutStep === 'confirm' && Boolean(resource?.id),
  });
  function handleSelectCoupon(coupon?: CheckoutCoupon) {
    setSelectedCouponCode(coupon?.code ?? '');
  }
  function applyDeliveryResult(nextDelivery: ResourceDelivery) {
    setDetailState((current) => {
      if (!current.payload?.resource) return current;
      const previous = current.payload.resource.delivery;
      const remaining = nextDelivery.remainingOpenCount ?? previous?.remainingOpenCount ?? 0;
      const graceActive = Boolean(nextDelivery.graceUntil && new Date(nextDelivery.graceUntil).getTime() >= Date.now());
      const status: 'available' | 'exhausted' = remaining > 0 || graceActive ? 'available' : 'exhausted';
      const reissueCount = previous?.reissueCount ?? 0;
      return {
        ...current,
        payload: {
          ...current.payload,
          resource: {
            ...current.payload.resource,
            delivery: {
              status,
              remainingOpenCount: remaining,
              expiresAt: nextDelivery.expiresAt ?? previous?.expiresAt,
              firstOpenFree: false,
              graceActive,
              graceUntil: nextDelivery.graceUntil ?? previous?.graceUntil,
              freeWithinMinutes: nextDelivery.freeWithinMinutes ?? previous?.freeWithinMinutes ?? 5,
              canOpen: status === 'available',
              canSelfReissue: status !== 'available' && reissueCount < 1,
              reissueCount,
              maxOpenCount: previous?.maxOpenCount,
              expireDays: previous?.expireDays,
            },
          },
        },
      };
    });
  }

  async function openDeliveryForResource() {
    if (!resource || deliveryLoading) {
      return;
    }

    setDeliveryError('');
    setReissueNotice('');
    setDelivery(null);
    setDeliveryLoading(true);
    try {
      const nextDelivery = await openResourceDelivery(resource.slug);
      setDelivery(nextDelivery);
      applyDeliveryResult(nextDelivery);
      setLocalUnlocked(true);
      setCheckoutOpen(true);
    } catch (error: unknown) {
      const apiError = createApiError(error);
      setDeliveryError(apiError.status ? apiError.message : config.errorDeliveryFailed);
      if (apiError.status === 400) {
        fetchResourceDetail(resource.slug)
          .then((payload) => setDetailState({ payload, loading: false, errorMessage: '' }))
          .catch(() => {});
      }
    } finally {
      setDeliveryLoading(false);
    }
  }

  async function handleRequestReissue() {
    if (!resource || reissueLoading) {
      return;
    }

    setReissueLoading(true);
    setDeliveryError('');
    setReissueNotice('');
    try {
      const result = await requestResourceDeliveryReissue(resource.slug);
      setReissueNotice(result.message);
      if (result.mode === 'reissued') {
        const payload = await fetchResourceDetail(resource.slug);
        setDetailState({ payload, loading: false, errorMessage: '' });
      }
    } catch (error: unknown) {
      const apiError = createApiError(error);
      setDeliveryError(apiError.status ? apiError.message : '补发申请失败，请稍后重试');
    } finally {
      setReissueLoading(false);
    }
  }

  function resetPurchaseFlow() {
    setOrder(null);
    setOrderError('');
    setPaymentError('');
    setSelectedCouponCode('');
  }

  function handleCtaClick() {
    if (!resource || cta.disabled) {
      return;
    }

    if (cta.action === 'login') {
      navigate(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }

    if (cta.action === 'reissue') {
      void handleRequestReissue();
      return;
    }

    if (cta.action === 'openDelivery') {
      void openDeliveryForResource();
      return;
    }

    if (cta.action === 'purchase' || cta.action === 'vipUnlock') {
      resetPurchaseFlow();
      setDelivery(null);
      setDeliveryError('');
      setOrder(null);
      orderRequestIdRef.current = createClientRequestId();
      setCheckoutOpen(true);
    }
  }

  async function handleSubmitOrder() {
    if (!resource || orderLoading) {
      return;
    }

    await ensureLocationConsent();
    setOrderLoading(true);
    setOrderError('');
    try {
      const clientMeta = await buildOrderClientMeta();
      setCheckInCoinAmount(0);
      const nextOrder = await createResourceOrder({
        resourceId: resource.id,
        slug: resource.slug,
        ...clientMeta,
        ...(selectedCouponCode ? { couponCode: selectedCouponCode } : {}),
        clientRequestId: orderRequestIdRef.current ??= createClientRequestId(),
      });
      setOrder(nextOrder);
      void syncOrderLocation(nextOrder.orderNo);
    } catch {
      setOrderError(config.errorOrderFailed);
    } finally {
      setOrderLoading(false);
    }
  }

  async function finishResourcePayment() {
    if (!resource) return;
    const nextDelivery = await openResourceDelivery(resource.slug);
    setDelivery(nextDelivery);
    applyDeliveryResult(nextDelivery);
    setDeliveryError('');
    setLocalUnlocked(true);
    orderRequestIdRef.current = null;
  }

  async function handleConfirmPayment() {
    if (!resource || !order?.orderNo || payLoading) {
      return;
    }

    setPayLoading(true);
    setPaymentError('');
    try {
      const paymentResult = checkInCoinAmount > 0
        ? await payResourceOrder(order.orderNo, checkInCoinAmount)
        : await payResourceOrder(order.orderNo);
      const paymentStatus = paymentResult.status?.toLowerCase();
      const paymentSucceeded = paymentResult.paid === true || paymentStatus === 'paid' || paymentStatus === 'success';
      const paymentFailed = paymentResult.paid === false || paymentStatus === 'failed' || paymentStatus === 'canceled';

      if (paymentFailed || !paymentSucceeded) {
        setPaymentError(config.errorPaymentFailed);
        return;
      }

      await finishResourcePayment();
    } catch {
      // Network/timeout: the server may already have committed the payment.
      try {
        const status = await fetchOrderStatus(order.orderNo);
        if (status.status === 'Paid') {
          await finishResourcePayment();
          return;
        }
      } catch {
        // Keep the original payment error below.
      }
      setPaymentError(config.errorDeliveryFailed);
    } finally {
      setPayLoading(false);
    }
  }

  if (detailState.loading) {
    return (
      <main className="resource-detail-page">
        <PageState variant="loading" title={config.loadingTitle} description={config.loadingDescription} />
      </main>
    );
  }

  if (detailState.errorMessage || !resource) {
    return (
      <main className="resource-detail-page">
        <PageState variant="error" title={config.errorTitle} description={detailState.errorMessage || config.errorDescription} />
      </main>
    );
  }

  const related = detailState.payload?.related ?? [];
  const category = resource.category?.name ?? '货源';
  const fileList = resource.fileList ?? [];
  const previewImages = resource.previewImages ?? [];
  const faqItems = resource.faqItems ?? [];
  const hasSpecs = Boolean(
    resource.version
    || resource.compatibility
    || resource.changelog
    || fileList.length
    || previewImages.length
    || faqItems.length
    || resource.updatedAt,
  );

  return (
    <main className="resource-detail-page">
      <nav className="resource-detail-breadcrumb" aria-label="详情面包屑">
        <Link to={listReturnPath}>资源商城</Link>
        <span aria-hidden="true">/</span>
        <span>{category}</span>
      </nav>

      {reissueNotice ? <p className="resource-detail-success" role="status">{reissueNotice}</p> : null}

      <section className="resource-detail-hero" aria-labelledby="resource-detail-title">
        <div
          className="resource-detail-hero__media"
          style={{ backgroundImage: `url(${coverFallback(category)})` }}
        >
          {resource.coverImage && !coverFailed ? (
            <img
              className="resource-detail-hero__cover"
              src={resource.coverImage}
              alt={resource.title}
              loading="eager"
              onError={() => setCoverFailed(true)}
            />
          ) : null}
          <div className="resource-detail-hero__media-top">
            <span>{category}</span>
            {resource.vipFree ? <span className="resource-detail-hero__media-flag">{resource.purchased ? '已领取' : '会员免费'}</span> : null}
          </div>
        </div>

        <div className="resource-detail-hero__content">
          {resource.rating && resource.rating.count > 0 ? (
            <p className="resource-detail-rating" aria-label={`评分 ${resource.rating.average}，共 ${resource.rating.count} 条评价`}>
              <span aria-hidden="true">{'★'.repeat(Math.round(resource.rating.average))}{'☆'.repeat(5 - Math.round(resource.rating.average))}</span>
              <strong>{resource.rating.average.toFixed(1)}</strong>
              <span>{resource.rating.count} 条评价</span>
            </p>
          ) : null}
          <div className="resource-detail-hero__badges" aria-label="资源标签">
            {resource.category ? <StatusTag>{resource.category.name}</StatusTag> : null}
            {resource.isConsignment ? <StatusTag variant="warning">寄售</StatusTag> : null}
            {resource.vipIncluded && !resource.isConsignment ? (
              <StatusTag variant="member">{config.tagMemberResource}</StatusTag>
            ) : null}
            {getStockStatus(resource) === 'outOfStock' ? <StatusTag variant="warning">{config.tagOutOfStock}</StatusTag> : null}
          </div>

          <h1 id="resource-detail-title">{resource.title}</h1>
          {resource.summary ? <p className="resource-detail-hero__summary">{resource.summary}</p> : null}

          {resource.restricted ? (
            <p className="resource-detail-restricted" role="alert">
              账号封禁期间仅可浏览内容，已购买资源不可访问，也不能继续购买。请前往个人中心申请解封。
            </p>
          ) : null}

          <div className="resource-detail-price-row" aria-label="价格信息">
            <PricePair
              className="resource-detail-price-pair"
              price={resource.price}
              memberPrice={detailMemberPrice}
              memberPriceKnown={detailMemberPriceKnown}
              vipFree={resource.vipFree}
              consignment={resource.isConsignment}
              size="lg"
              layout="inline"
              memberLabel={!isMemberViewer && !resource.isConsignment ? '最低会员价' : '会员价'}
              memberHint={!resource.isConsignment ? (
                <MemberPriceTierTooltip
                  listPrice={resource.price}
                  memberPrice={resource.memberPrice}
                  vipIncluded={resource.vipIncluded}
                  consignment={resource.isConsignment}
                  isMember={isMemberViewer}
                />
              ) : null}
            />
            {resource.purchased ? <StatusTag variant="member">已购</StatusTag> : null}
            {resource.vipFree && !resource.purchased ? <StatusTag variant="member">会员免费</StatusTag> : null}
          </div>
          {resource.isConsignment ? (
            <p className="resource-detail-price-note">寄售商品不参与会员折扣和会员免费领取。</p>
          ) : resource.vipFree && !resource.purchased ? (
            <p className="resource-detail-price-note">{vipClaimNote}</p>
          ) : resource.vipIncluded && !resource.purchased ? (
            <p className="resource-detail-price-note">该资源属于终身 VIP 专区；体验/包月按会员折扣购买，终身 VIP 可免费领取。</p>
          ) : typeof detailMemberPrice === 'number' && detailMemberPrice > 0 && detailMemberPrice < resource.price ? (
            <p className="resource-detail-price-note">
              会员价 {formatPriceAsStars(detailMemberPrice)} 起；实际按会员套餐折扣结算，寄售商品除外。
            </p>
          ) : null}

          {resource.delivery ? (
            <div className="resource-detail-delivery-state" aria-label="交付状态">
              <span className={`resource-detail-delivery-state__badge resource-detail-delivery-state__badge--${resource.delivery.status}`}>
                {deliveryStatusText}
              </span>
              <span>剩余 {resource.delivery.remainingOpenCount} 次查看</span>
              <span>有效期至 {formatDateTime(resource.delivery.expiresAt)}</span>
              {resource.delivery.status === 'available' && resource.delivery.firstOpenFree ? (
                <span>首次交付不扣次数</span>
              ) : null}
              {resource.delivery.graceActive ? (
                <span>{resource.delivery.freeWithinMinutes ?? 5} 分钟内重新查看不扣次数</span>
              ) : null}
              {resource.delivery.canSelfReissue ? <span>可免费补发一次</span> : null}
            </div>
          ) : null}

          <div className="resource-detail-buy">
            <Button type="button" onClick={handleCtaClick} disabled={cta.disabled || deliveryLoading || reissueLoading}>
              {ctaLabel}
            </Button>
            <span>支付后自动发放网盘交付凭证</span>
          </div>

          <dl className="resource-detail-metrics" aria-label="资源数据">
            <div>
              <dt>{config.labelViews}</dt>
              <dd>{resource.views ?? 0}</dd>
            </div>
            <div>
              <dt>{config.labelSales}</dt>
              <dd>{resource.sales ?? 0}</dd>
            </div>
            <div>
              <dt>{config.labelStock}</dt>
              <dd>{resource.inventory?.available ?? config.stockSufficient}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="resource-detail-assurance" aria-label="交付说明">
        <div>
          <strong>网盘交付</strong>
          <span>支付后自动发放，首次交付不扣查看次数</span>
        </div>
        <div>
          <strong>查看规则</strong>
          <span>5 分钟内重新查看不扣次数；之后每次重新查看消耗 1 次</span>
        </div>
        <div>
          <strong>补发保障</strong>
          <span>有效期内支持 1 次免费自助补发，之后转客服处理</span>
        </div>
      </div>

      <Card className="resource-detail-section resource-detail-description">
        <div className="resource-detail-section__head">
          <h2>{config.sectionDescription}</h2>
          <span>{category}</span>
        </div>
        <p>{resource.description || resource.summary || config.emptyDescription}</p>
        {resource.tags?.length ? (
          <div className="resource-detail-tags" aria-label="资源关键词">
            {resource.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        ) : null}
      </Card>

      {hasSpecs ? (
        <Card className="resource-detail-section resource-detail-spec">
          <div className="resource-detail-section__head">
            <h2>资源规格</h2>
            <span>{resource.updatedAt ? `更新于 ${formatDateTime(resource.updatedAt)}` : category}</span>
          </div>
          <dl className="resource-detail-spec__grid">
            {resource.version ? (
              <div>
                <dt>版本</dt>
                <dd>{resource.version}</dd>
              </div>
            ) : null}
            {resource.compatibility ? (
              <div>
                <dt>兼容环境</dt>
                <dd>{resource.compatibility}</dd>
              </div>
            ) : null}
            {resource.updatedAt ? (
              <div>
                <dt>最近更新</dt>
                <dd>{formatDateTime(resource.updatedAt)}</dd>
              </div>
            ) : null}
          </dl>
          {fileList.length ? (
            <div className="resource-detail-spec__block">
              <h3>文件清单</h3>
              <ul className="resource-detail-spec__files">
                {fileList.map((file) => <li key={file}>{file}</li>)}
              </ul>
            </div>
          ) : null}
          {resource.changelog ? (
            <div className="resource-detail-spec__block">
              <h3>更新日志</h3>
              <p className="resource-detail-spec__changelog">{resource.changelog}</p>
            </div>
          ) : null}
          {previewImages.length ? (
            <div className="resource-detail-spec__block">
              <h3>预览图</h3>
              <div className="resource-detail-spec__previews">
                {previewImages.map((image, index) => (
                  <button
                    key={`${image}-${index}`}
                    type="button"
                    className="resource-detail-spec__preview"
                    aria-label={`放大查看 ${resource.title} 预览图 ${index + 1}`}
                    onClick={() => setLightboxIndex(index)}
                  >
                    <img src={image} alt={`${resource.title} 预览图 ${index + 1}`} loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {faqItems.length ? (
            <div className="resource-detail-spec__block">
              <h3>常见问题</h3>
              <div className="resource-detail-faq">
                {faqItems.map((item, index) => (
                  <details key={`${item.question}-${index}`} className="resource-detail-faq__item">
                    <summary>{item.question}</summary>
                    <p>{item.answer}</p>
                  </details>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      {related.length ? (
        <section className="resource-detail-related" aria-labelledby="resource-related-title">
          <div className="resource-detail-section__head">
            <h2 id="resource-related-title">相关货源</h2>
            <Link to="/resources">查看全部</Link>
          </div>
          <ul className="resource-detail-related__list" aria-label="相关货源列表">
            {related.slice(0, 3).map((item) => (
              <li key={item.id}>
                <ResourceCard
                  resource={{ ...item, inventoryAvailable: item.inventoryAvailable ?? undefined }}
                  variant="row"
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {deliveryLoading ? <PageState variant="loading" title="交付打开中..." description="正在获取资源交付信息" /> : null}
      {deliveryError ? <p className="resource-detail-delivery-error" role="alert">{deliveryError}</p> : null}

      <section className="resource-detail-engagement" aria-label="资源互动">
        <Card className="resource-detail-engagement__header">
          <div>
            <h2>{config.sectionInteraction}</h2>
            <p>{config.interactionHint}</p>
          </div>
          <FavoriteButton resourceId={resource.id} initiallyFavorited={Boolean(resource.favorite)} />
        </Card>
        <CommentForm
          resourceId={resource.id}
          canRate={Boolean(resource.purchased || resource.unlocked)}
          onSubmitted={() => setCommentRefreshKey((k) => k + 1)}
        />
        <CommentList resourceId={resource.id} refreshKey={commentRefreshKey} />
      </section>

      <StickyActionBar className="resource-detail-cta" role="region" aria-label="资源购买操作">
        <div className="resource-detail-cta__price">
          <span>原价 {formatPriceAsStars(resource.price)}</span>
          <strong>
            {isMemberViewer ? '会员价' : '最低会员价'} {memberPriceDisplay(resource, isMemberViewer, lowestMemberPrice)}
            {!resource.isConsignment ? (
              <MemberPriceTierTooltip
                listPrice={resource.price}
                memberPrice={resource.memberPrice}
                vipIncluded={resource.vipIncluded}
                consignment={resource.isConsignment}
                isMember={isMemberViewer}
              />
            ) : null}
          </strong>
        </div>
        <Button type="button" onClick={handleCtaClick} disabled={cta.disabled || deliveryLoading || reissueLoading}>
          {ctaLabel}
        </Button>
      </StickyActionBar>

      <ResourceCheckoutSheet
        open={checkoutOpen}
        step={checkoutStep}
        mode={isVipUnlockFlow ? 'vipUnlock' : 'purchase'}
        resource={resource}
        order={order}
        delivery={delivery}
        balance={balance}
        checkInCoinBalance={checkInCoinBalance}
        checkInCoinAmount={checkInCoinAmount}
        onCheckInCoinAmountChange={setCheckInCoinAmount}
        loading={orderLoading}
        paying={payLoading}
        errorMessage={orderError}
        paymentError={paymentError}
        couponData={checkoutCoupons.data}
        couponLoading={checkoutCoupons.loading}
        couponError={checkoutCoupons.error}
        selectedCouponCode={selectedCouponCode}
        onSelectCoupon={handleSelectCoupon}
        onSubmit={handleSubmitOrder}
        onPay={handleConfirmPayment}
        onClose={() => {
          setCheckoutOpen(false);
          setOrderError('');
          setPaymentError('');
        }}
      />
      {locationConsentDialog}
      {lightboxIndex !== null ? (
        <ImageLightbox
          images={previewImages}
          index={lightboxIndex}
          title={resource.title}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      ) : null}
    </main>
  );
}
