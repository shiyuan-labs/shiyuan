import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { UserOrder } from '../../entities/order/types';
import { Button } from '../../shared/ui/Button';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { Icon } from '../../shared/ui/Icon';
import { formatPriceAsStars, formatStarAmount } from '../../shared/format/stars';
import { formatDateTime } from '../../shared/format/date';

type OrdersPanelProps = {
  orders: UserOrder[];
  onPay: (orderNo: string) => Promise<unknown> | void;
  onCancel?: (orderNo: string) => Promise<unknown> | void;
};

const PREVIEW_LIMIT = 3;

function getStatusLabel(status: string) {
  if (status === 'PendingPayment') {
    return '待支付';
  }
  if (status === 'Paid') {
    return '已支付';
  }
  if (status === 'Cancelled') {
    return '已取消';
  }
  if (status === 'Refunding') {
    return '退款中';
  }
  if (status === 'Refunded') {
    return '已退款';
  }
  return status;
}

function timeValue(value?: string) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function sortByRecent(orders: UserOrder[]) {
  return orders
    .map((order, index) => ({ order, index }))
    .sort((left, right) => timeValue(right.order.createdAt) - timeValue(left.order.createdAt) || left.index - right.index)
    .map((item) => item.order);
}

function orderSearchText(order: UserOrder) {
  return [
    order.title,
    order.orderNo,
    order.status,
    getStatusLabel(order.status),
    order.resourceSlug,
    order.bundleSlug,
    ...(order.resourceSlugs ?? []),
    ...(order.resources?.flatMap((resource) => [resource.title, resource.slug]) ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export function OrdersPanel({ orders, onPay, onCancel }: OrdersPanelProps) {
  const navigate = useNavigate();
  const [submittingOrderNo, setSubmittingOrderNo] = useState<string | null>(null);
  const [cancellingOrderNo, setCancellingOrderNo] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [keyword, setKeyword] = useState('');
  const submittingRef = useRef(false);
  const cancellingRef = useRef(false);
  const sortedOrders = useMemo(() => sortByRecent(orders), [orders]);
  const previewOrders = useMemo(() => sortedOrders.slice(0, PREVIEW_LIMIT), [sortedOrders]);
  const filteredOrders = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    return query ? sortedOrders.filter((order) => orderSearchText(order).includes(query)) : sortedOrders;
  }, [keyword, sortedOrders]);

  async function handlePay(orderNo: string) {
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setSubmittingOrderNo(orderNo);
    try {
      await onPay(orderNo);
    } finally {
      submittingRef.current = false;
      setSubmittingOrderNo(null);
    }
  }

  async function handleCancel(orderNo: string) {
    if (!onCancel || cancellingRef.current) {
      return;
    }
    cancellingRef.current = true;
    setCancellingOrderNo(orderNo);
    try {
      await onCancel(orderNo);
    } finally {
      cancellingRef.current = false;
      setCancellingOrderNo(null);
    }
  }

  function closeExpanded() {
    setExpanded(false);
    setKeyword('');
  }

  function renderOrderItem(order: UserOrder) {
    const memberPrice = typeof order.memberPrice === 'number'
      && order.memberPrice > 0
      && (typeof order.originalAmount !== 'number' || order.memberPrice < order.originalAmount)
      ? order.memberPrice
      : null;

    return (
      <Link
        className="dashboard-page__item dashboard-page__item--clickable"
        key={order.orderNo}
        role="listitem"
        to={`/orders/${order.orderNo}`}
      >
        <div className="dashboard-page__item-main">
          <h3>{order.title}</h3>
          <div className="dashboard-page__item-meta">
            <span>{order.orderNo}</span>
            {order.createdAt ? <span>{formatDateTime(order.createdAt)}</span> : null}
          </div>
          {order.status === 'PendingPayment' && order.expiresAt ? (
            <small className="dashboard-page__item-expiry">请在 {formatDateTime(order.expiresAt)} 前支付，超时自动取消</small>
          ) : null}
          {typeof order.originalAmount === 'number' ? (
            <small className="dashboard-page__item-price-compare">
              原价 {formatPriceAsStars(order.originalAmount)}
              {memberPrice !== null ? ` · 会员价 ${formatPriceAsStars(memberPrice)}` : ''}
            </small>
          ) : null}
          <span className="dashboard-page__item-view">
            查看详情
            <span aria-hidden="true">→</span>
          </span>
        </div>
        <div className="dashboard-page__item-action" onClick={(e) => e.preventDefault()}>
          <strong>{order.type === 'Recharge' ? `¥${Number(order.amount ?? 0).toFixed(2)}` : formatPriceAsStars(order.amount)}</strong>
          {Number(order.checkInCoinUsed ?? 0) > 0 ? (
            <small>签到币抵扣 {formatStarAmount(order.checkInCoinUsed)}</small>
          ) : null}
          <span className={order.status === 'PendingPayment' ? 'dashboard-page__badge dashboard-page__badge--warning' : 'dashboard-page__badge'}>
            {getStatusLabel(order.status)}
          </span>
          {order.status === 'PendingPayment' ? (
            <>
              {order.type === 'Recharge' ? (
                <Button
                  variant="member"
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    navigate(`/pay/${encodeURIComponent(order.orderNo)}`);
                  }}
                >
                  去充值
                </Button>
              ) : (
                <Button
                  variant="member"
                  type="button"
                  disabled={submittingOrderNo === order.orderNo || cancellingOrderNo === order.orderNo}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handlePay(order.orderNo);
                  }}
                >
                  {submittingOrderNo === order.orderNo ? '支付中...' : '补支付'}
                </Button>
              )}
              {onCancel ? (
                <Button
                  variant="secondary"
                  type="button"
                  disabled={cancellingOrderNo === order.orderNo || submittingOrderNo === order.orderNo}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleCancel(order.orderNo);
                  }}
                >
                  {cancellingOrderNo === order.orderNo ? '取消中...' : '取消订单'}
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
      </Link>
    );
  }

  if (orders.length === 0) {
    return <p className="dashboard-page__empty">暂无订单</p>;
  }

  return (
    <>
      <div className="dashboard-page__list-head" aria-hidden="true">
        <span>订单</span>
        <span>金额 / 状态</span>
      </div>
      <div className="dashboard-page__list" role="list" aria-label="订单列表">
        {previewOrders.map(renderOrderItem)}
      </div>
      {sortedOrders.length > PREVIEW_LIMIT ? (
        <button type="button" className="dashboard-page__more-button" onClick={() => setExpanded(true)}>
          <span>查看更多订单</span>
          <small>共 {sortedOrders.length} 条，仅展示最近 {PREVIEW_LIMIT} 条</small>
          <Icon name="chevron-down" size={14} />
        </button>
      ) : null}

      <BottomSheet open={expanded} onClose={closeExpanded} title="全部订单" full>
        <div className="dashboard-page__overlay-search">
          <Icon name="search" size={16} />
          <input
            aria-label="搜索订单"
            placeholder="搜索资源名称、订单号或状态"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>
        <p className="dashboard-page__overlay-count">
          共 {filteredOrders.length} 条订单{keyword.trim() ? '（已筛选）' : ''}
        </p>
        <div className="dashboard-page__list" role="list" aria-label="全部订单列表">
          {filteredOrders.map(renderOrderItem)}
        </div>
        {filteredOrders.length === 0 ? <p className="dashboard-page__empty">没有匹配的订单</p> : null}
      </BottomSheet>
    </>
  );
}
