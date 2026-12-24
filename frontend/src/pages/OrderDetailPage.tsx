import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { cancelUserOrder, fetchUserOrders } from '../entities/order/api';
import { fetchRefunds, refundStatusLabel, type Refund } from '../entities/support/api';
import type { UserOrder } from '../entities/order/types';
import { payMembershipOrder } from '../entities/membership/api';
import { payResourceOrder } from '../features/purchase/orderApi';
import { fetchAccountSummary } from '../entities/account/api';
import { PaymentSheet } from '../widgets/PaymentSheet';
import { createApiError } from '../shared/api/http';
import { formatPriceAsStars } from '../shared/format/stars';
import { formatDateTime } from '../shared/format/date';
import { Button } from '../shared/ui/Button';
import { BottomSheet } from '../shared/ui/BottomSheet';
import { RefundSheet } from '../features/refund/RefundSheet';
import { PageState } from '../shared/ui/PageState';
import { StatusTag } from '../shared/ui/StatusTag';
import { ResourceUsageNotice } from '../shared/ui/ResourceUsageNotice';
import { MemberPriceTierTooltip } from '../features/membership/MemberPriceTierTooltip';
import { useViewerIsVip } from '../features/auth/useViewerIsVip';
import { OnlinePaymentLink } from '../features/payment/OnlinePaymentLink';
import { useOrderDetailPageConfig } from '../entities/pageConfig/pageConfigHooks';
import { useCountdown } from '../shared/hooks/useCountdown';
import { formatCountdown } from '../shared/format/countdown';
import './OrderDetailPage.css';
import '../shared/styles/market-pages.css';

function normalizeBundleResources(order: UserOrder): UserOrder {
  if ((order.type === 'Bundle' || order.type === 'Recharge') && order.resourceSlugs && order.resourceSlugs.length > 0 && !order.resources?.length) {
    return {
      ...order,
      resources: order.resourceSlugs.map((slug) => ({ slug, title: slug })),
    };
  }
  if (order.type === 'Bundle' && order.resourceSlug && !order.resourceSlugs?.length && !order.resources?.length) {
    // Fallback for old orders that only have a single resourceSlug
    const slugs = order.resourceSlug.split(',').map((s) => s.trim()).filter(Boolean);
    return {
      ...order,
      resources: slugs.map((slug) => ({ slug, title: slug })),
    };
  }
  return order;
}

export default function OrderDetailPage() {
  const { orderNo } = useParams<{ orderNo: string }>();
  const [order, setOrder] = useState<UserOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [refund, setRefund] = useState<Refund | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [checkInCoinBalance, setCheckInCoinBalance] = useState(0);
  const [checkInCoinAmount, setCheckInCoinAmount] = useState(0);
  const config = useOrderDetailPageConfig();
  const isVip = useViewerIsVip();
  const paymentRemaining = useCountdown(order?.status === 'PendingPayment' ? order.expiresAt : null);

  useEffect(() => {
    let active = true;
    fetchAccountSummary()
      .then((summary) => {
        if (active) setCheckInCoinBalance(summary.wallet?.checkInCoinBalance ?? 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      fetchUserOrders(),
      fetchRefunds().catch(() => [] as Refund[]),
    ])
      .then(([orders, refunds]) => {
        if (!active) return;
        const found = orders.find((o) => o.orderNo === orderNo);
        if (found) {
          setOrder(normalizeBundleResources(found));
          setRefund(refunds.find((item) => item.orderNo === found.orderNo) ?? null);
        } else {
          setError(config.errorOrderNotFound);
        }
      })
      .catch(() => {
        if (active) setError(config.errorLoadFailed);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [orderNo, config.errorOrderNotFound, config.errorLoadFailed]);

  if (loading) {
    return <PageState variant="loading" title={config.loadingTitle} description={config.loadingDescription} />;
  }

  if (error || !order) {
    return <PageState variant="error" title={config.errorTitle} description={error || config.errorNotFound} />;
  }

  async function reloadOrder() {
    try {
      const orders = await fetchUserOrders();
      const found = orders.find((item) => item.orderNo === orderNo);
      if (found) setOrder(normalizeBundleResources(found));
    } catch {
      // Keep the current order visible; the payment result is already reflected by the API.
    }
  }

  function handlePay() {
    if (!order || paying || order.status !== 'PendingPayment' || order.type === 'Recharge') return;
    setPayError('');
    setCheckInCoinAmount(0);
    setPaymentOpen(true);
  }

  async function handleConfirmPayment() {
    if (!order || paying || order.status !== 'PendingPayment') return;
    setPaying(true);
    setPayError('');
    try {
      if (order.type === 'Membership') {
        if (checkInCoinAmount > 0) await payMembershipOrder(order.orderNo, checkInCoinAmount);
        else await payMembershipOrder(order.orderNo);
      } else {
        if (checkInCoinAmount > 0) await payResourceOrder(order.orderNo, checkInCoinAmount);
        else await payResourceOrder(order.orderNo);
      }
      setPaymentOpen(false);
      await reloadOrder();
    } catch (error: unknown) {
      setPayError(createApiError(error).message);
      await reloadOrder();
    } finally {
      setPaying(false);
    }
  }

  async function handleCancel() {
    if (!order || cancelling) return;
    setCancelling(true);
    setCancelError('');
    try {
      await cancelUserOrder(order.orderNo);
      setOrder({ ...order, status: 'Cancelled', cancellable: false });
    } catch {
      setCancelError('取消订单失败，请稍后重试');
    } finally {
      setCancelling(false);
    }
  }

  const getStatusLabel = (status: string) => {
    if (status === 'PendingPayment') return config.statusPendingPayment;
    if (status === 'Paid') return config.statusPaid;
    if (status === 'Cancelled') return config.statusCancelled;
    if (status === 'Refunding') return config.statusRefunding;
    if (status === 'Refunded') return config.statusRefunded;
    return status;
  };

  const getOrderTypeLabel = (type: string) => {
    if (type === 'Membership') return config.typeMembership;
    if (type === 'Recharge') return '星币充值';
    if (type === 'Bundle') return config.typeBundle;
    return config.typeResource;
  };

  const paidLike = order.status === 'Paid' || order.status === 'Refunding' || order.status === 'Refunded';

  function downloadReceipt() {
    if (!order) return;
    const current = order;
    const lines = [
      '拾源 SRC.BEST 订单凭证',
      `订单号：${current.orderNo}`,
      `商品：${current.title}`,
      ...(typeof current.originalAmount === 'number' ? [`原价：${formatPriceAsStars(current.originalAmount)}`] : []),
      ...(typeof current.memberPrice === 'number' ? [`会员价：${formatPriceAsStars(current.memberPrice)}`] : []),
      `金额：${formatPriceAsStars(current.amount)}`,
      ...(typeof current.couponDiscountAmount === 'number' && current.couponDiscountAmount > 0
        ? [`优惠券减免：-${formatPriceAsStars(current.couponDiscountAmount)}`, `使用优惠券：${current.couponName || current.couponCode || '-'}`]
        : []),
      `状态：${getStatusLabel(current.status)}`,
      `下单时间：${current.createdAt ? formatDateTime(current.createdAt) : '-'}`,
      `支付时间：${current.status === 'Paid' ? '已支付' : '-'}`,
      '',
      '资源使用提醒：',
      '本站资源来自网络公开信息整理或由资源提供方提供。请在遵守资源授权范围和所在地法律法规的前提下使用，并在下载后 24 小时内删除，勿用于传播、转售或其他侵犯他人权利的用途。',
      '因用户违反法律法规或授权范围使用资源产生的责任，由用户自行承担；如权利人认为内容侵权，请通过站内侵权投诉渠道联系。',
      '',
      '本凭证由系统生成，仅用于订单信息留档。'
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${current.orderNo}-receipt.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  const refundStage = order.status === 'Refunding' || order.status === 'Refunded';
  const inAfterSales = refundStage || Boolean(refund);
  const isBundle = order.type !== 'Recharge' && (order.type === 'Bundle' || Boolean(order.resources && order.resources.length > 1));
  const couponLabel = order.couponName && order.couponCode
    ? `${order.couponName}（${order.couponCode}）`
    : order.couponName || order.couponCode || '';
  const couponDiscount = order.couponDiscountAmount ?? 0;
  const hasCouponDiscount = couponDiscount > 0;
  const originalAmount = typeof order.originalAmount === 'number' ? order.originalAmount : order.amount;
  const memberPrice = order.memberPrice;
  const hasMemberPrice = typeof memberPrice === 'number'
    && memberPrice > 0
    && (typeof originalAmount !== 'number' || memberPrice < originalAmount);
  const memberDisplayPrice = isVip && typeof order.amount === 'number'
    ? order.amount + couponDiscount
    : memberPrice;

  return (
    <section className="order-detail-page">
      <header className="order-detail-page__hero">
        <Link to="/dashboard?tab=orders" className="order-detail-page__back-link">
          {config.backLinkText}
        </Link>
        <p className="page-eyebrow">订单回执</p>
        <h1 id="order-detail-title">{order.title}</h1>
        <p className="order-detail-page__order-no">{order.orderNo}</p>
        <StatusTag variant={order.status === 'PendingPayment' ? 'warning' : undefined}>
          {getStatusLabel(order.status)}
        </StatusTag>
      </header>

      <ol className="order-detail-page__steps" aria-label="订单进度">
        <li className="is-done">提交订单</li>
        <li className={paidLike ? 'is-done' : 'is-current'}>支付</li>
        <li className={paidLike && !refundStage ? 'is-current' : paidLike ? 'is-done' : ''}>交付</li>
        <li className={refundStage ? 'is-current' : ''}>售后</li>
      </ol>

      {!inAfterSales ? <ResourceUsageNotice /> : null}

      <section className="order-detail-page__info" aria-label="订单信息">
        <div className="order-detail-page__amount">
          <span>{order.type === 'Recharge' ? '充值金额' : config.labelAmount}</span>
          <strong>{order.type === 'Recharge' ? `¥${Number(order.amount ?? 0).toFixed(2)}` : formatPriceAsStars(order.amount)}</strong>
        </div>
        <dl className="order-detail-page__fields">
          {typeof originalAmount === 'number' ? (
            <div>
              <dt>原价</dt>
              <dd>{formatPriceAsStars(originalAmount)}</dd>
            </div>
          ) : null}
          {hasMemberPrice ? (
            <div>
              <dt>{isVip ? '会员价' : '最低会员价'}</dt>
              <dd>
                {formatPriceAsStars(memberDisplayPrice)}
                <MemberPriceTierTooltip
                  listPrice={typeof originalAmount === 'number' ? originalAmount : null}
                  memberPrice={memberPrice}
                  isMember={isVip}
                />
              </dd>
            </div>
          ) : null}
          <div>
            <dt>{config.labelStatus}</dt>
            <dd>{getStatusLabel(order.status)}</dd>
          </div>
          {order.createdAt ? (
            <div>
              <dt>{config.labelCreatedAt}</dt>
              <dd>{formatDateTime(order.createdAt)}</dd>
            </div>
          ) : null}
          {order.status === 'PendingPayment' && order.expiresAt ? (
            <div>
              <dt>支付截止</dt>
              <dd>
                {formatDateTime(order.expiresAt)}
                {paymentRemaining !== null && paymentRemaining > 0
                  ? ` · 剩余 ${formatCountdown(paymentRemaining)}`
                  : ' · 已超时'}
              </dd>
            </div>
          ) : null}
          {Number(order.checkInCoinUsed ?? 0) > 0 ? (
            <div>
              <dt>签到币抵扣</dt>
              <dd>-{formatPriceAsStars(order.checkInCoinUsed)}</dd>
            </div>
          ) : null}
          {hasCouponDiscount ? (
            <>
              <div>
                <dt>优惠券减免</dt>
                <dd className="order-detail-page__coupon-discount">-{formatPriceAsStars(couponDiscount)}</dd>
              </div>
              <div>
                <dt>使用优惠券</dt>
                <dd>{couponLabel || '优惠券'}</dd>
              </div>
            </>
          ) : null}
          <div>
            <dt>{config.labelOrderType}</dt>
            <dd>{isBundle ? config.typeBundle : getOrderTypeLabel(order.type || 'Resource')}</dd>
          </div>
          <div>
            <dt>订单号</dt>
            <dd className="order-detail-page__mono">{order.orderNo}</dd>
          </div>
        </dl>
      </section>

      {order.resourceSlug && !order.resources?.length ? (
        <section className="order-detail-page__resources" aria-label={config.resourcesSectionTitle}>
          <p className="page-eyebrow">{config.resourcesSectionTitle}</p>
          <Link to={`/resources/${order.resourceSlug}`} className="order-detail-page__resource-link">
            {config.viewResourceLinkText}
          </Link>
        </section>
      ) : null}

      {order.resources && order.resources.length > 0 ? (
        <section className="order-detail-page__resources" aria-label={config.bundleResourcesSectionTitle}>
          <p className="page-eyebrow">{config.bundleResourcesSectionTitle}</p>
          <ul className="order-detail-page__resource-list" role="list" aria-label={config.bundleResourcesSectionTitle}>
            {order.resources.map((resource) => (
              <li key={resource.slug} role="listitem">
                <Link to={`/resources/${resource.slug}`}>
                  <span>{resource.title}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {order.status === 'Paid' || refund ? (
        <section className="order-detail-page__refund" aria-label="退款与售后">
          <p className="page-eyebrow">退款与售后</p>
          {refund ? (
            <div className="order-detail-page__refund-progress">
              <div className="order-detail-page__refund-head">
                <strong>{refundStatusLabel(refund.status)}</strong>
                <span>{refund.currentStage}</span>
              </div>
              <p>{refund.nextStep}</p>
              {refund.reason ? <p>申请原因：{refund.reason}</p> : null}
              {refund.refundNo ? <small>{refund.refundNo}</small> : null}
            </div>
          ) : (
            <>
              <p className="order-detail-page__refund-hint">{order.type === 'Recharge' ? '充值退款将按原支付渠道退回，并扣除充值到账的星币（含赠送星币）；签到币不受影响。' : '数字资源交付后按《用户协议》中的退款规则处理；如遇无法交付、链接失效或描述严重不符，可在此提交申请。'}</p>
              <Button variant="secondary" type="button" onClick={() => setRefundOpen(true)}>申请退款</Button>
            </>
          )}
        </section>
      ) : null}

      {payError ? <p className="dashboard-page__error" role="alert">{payError}</p> : null}
      {cancelError ? <p className="dashboard-page__error" role="alert">{cancelError}</p> : null}
      <div className="order-detail-page__actions">
        {paidLike ? (
          <Button variant="secondary" type="button" onClick={downloadReceipt}>
            下载订单凭证
          </Button>
        ) : null}
        {order.status === 'PendingPayment' ? (
          <>
            {order.type !== 'Recharge' ? (
              <Button type="button" disabled={paying || cancelling} onClick={handlePay}>
                {paying ? '支付中...' : '立即支付'}
              </Button>
            ) : null}
            {typeof order.amount === 'number' && order.amount > 0 ? (
              <OnlinePaymentLink
                orderNo={order.orderNo}
                orderType={order.type === 'Membership' ? 'Membership' : order.type === 'Recharge' ? 'Recharge' : 'Resource'}
                className="order-detail-page__online-pay"
              />
            ) : null}
            <Button variant="secondary" type="button" disabled={cancelling || paying} onClick={handleCancel}>
              {cancelling ? '取消中...' : '取消订单'}
            </Button>
          </>
        ) : null}
        <Link to="/dashboard?tab=orders" className="order-detail-page__back-button">
          返回订单列表
        </Link>
      </div>

      <BottomSheet open={refundOpen} onClose={() => setRefundOpen(false)} title="申请退款" showClose>
        <RefundSheet
          fixedOrder={order}
          compact
          onSubmitted={(created) => {
            setRefund(created);
            setRefundOpen(false);
          }}
        />
      </BottomSheet>

      <PaymentSheet
        open={paymentOpen}
        orderNo={order.orderNo}
        amountText={formatPriceAsStars(order.amount)}
        payableAmount={order.amount}
        checkInCoinBalance={checkInCoinBalance}
        checkInCoinAmount={checkInCoinAmount}
        onCheckInCoinAmountChange={setCheckInCoinAmount}
        loading={paying}
        errorMessage={payError}
        onlinePayUrl={order.type === 'Membership' || Number(order.amount ?? 0) > 0 ? `/pay/${encodeURIComponent(order.orderNo)}` : undefined}
        orderType={order.type === 'Membership' ? 'Membership' : order.type === 'Recharge' ? 'Recharge' : 'Resource'}
        onConfirm={() => void handleConfirmPayment()}
        onClose={() => { if (!paying) { setPaymentOpen(false); setPayError(''); } }}
      />
    </section>
  );
}
