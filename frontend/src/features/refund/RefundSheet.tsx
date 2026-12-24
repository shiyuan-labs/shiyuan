import { type FormEvent, useEffect, useRef, useState } from 'react';
import { createRefund, fetchRefunds, refundStatusLabel, type Refund } from '../../entities/support/api';
import type { UserOrder } from '../../entities/order/types';
import { Button } from '../../shared/ui/Button';
import { formatDateTime } from '../../shared/format/date';
import { ResourceOrderPicker } from '../support/ResourceOrderPicker';
import '../support/support-sheet.css';
import { SupportEntityLink } from '../support/SupportLink';

type RefundSheetProps = {
  initialRefunds?: Refund[];
  orders?: UserOrder[];
  fixedOrder?: UserOrder;
  compact?: boolean;
  onSubmitted?: (refund: Refund) => void;
};

function filterPaidOrders(orders: UserOrder[]) {
  return orders.filter((o) => o.status === 'Paid');
}

export function RefundSheet({ initialRefunds, orders = [], fixedOrder, compact = false, onSubmitted }: RefundSheetProps) {
  const [refunds, setRefunds] = useState<Refund[]>(initialRefunds ?? []);
  const [orderNo, setOrderNo] = useState(fixedOrder?.orderNo ?? '');
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const visibleRefunds = refunds;
  const paidOrders = fixedOrder ? [fixedOrder] : filterPaidOrders(orders);

  useEffect(() => {
    if (fixedOrder) {
      setOrderNo(fixedOrder.orderNo);
    }
  }, [fixedOrder]);

  async function loadRefunds() {
    const data = await fetchRefunds();
    setRefunds(data);
  }

  useEffect(() => {
    let active = true;
    if (initialRefunds || compact) {
      return () => {
        active = false;
      };
    }

    fetchRefunds()
      .then((data) => {
        if (active) {
          setRefunds(data);
        }
      })
      .catch(() => {
        if (active) {
          setError('退款列表加载失败，请稍后重试');
        }
      });

    return () => {
      active = false;
    };
  }, [initialRefunds, compact]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }

    const payload = {
      orderNo: fixedOrder?.orderNo ?? orderNo.trim(),
      reason: reason.trim(),
      detail: detail.trim(),
    };

    if (!payload.orderNo) {
      setError('请选择要退款的订单');
      return;
    }

    if (!payload.reason || !payload.detail) {
      setError('请输入订单号、退款原因和详细说明');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError('');

    try {
      const createdRefund = await createRefund(payload);
      setOrderNo(fixedOrder?.orderNo ?? '');
      setReason('');
      setDetail('');
      setRefunds((current) => [createdRefund, ...current.filter((refund) => refund.id !== createdRefund.id)]);
      onSubmitted?.(createdRefund);
      if (!compact) {
        try {
          await loadRefunds();
        } catch {
          setError('退款申请已提交，列表刷新失败，请稍后手动刷新');
        }
      }
    } catch {
      setError('退款申请提交失败，请稍后重试');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section className={`support-sheet${compact ? ' support-sheet--compact' : ''}`} aria-label="退款服务">
      <div className="support-sheet__card">
        {!compact ? (
          <>
            <p className="page-eyebrow">退款申请</p>
            <h2>发起退款</h2>
          </>
        ) : fixedOrder ? (
          <div className="support-fixed-order">
            <span>申请退款的订单</span>
            <strong>{fixedOrder.title}</strong>
            <small>{fixedOrder.orderNo}</small>
          </div>
        ) : null}
        <form onSubmit={handleSubmit} noValidate>
          {!fixedOrder ? (
            <ResourceOrderPicker
              id="refund-order-no"
              label="选择退款资源"
              orders={paidOrders}
              value={orderNo}
              onChange={setOrderNo}
              placeholder="选择要退款的已购资源"
            />
          ) : null}

          <div className="support-form-group">
            <label htmlFor="refund-reason">退款原因</label>
            <input id="refund-reason" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
          </div>

          <div className="support-form-group">
            <label htmlFor="refund-detail">详细说明</label>
            <textarea id="refund-detail" rows={4} maxLength={2000} value={detail} onChange={(event) => setDetail(event.target.value)} />
          </div>

          {error ? <p className="support-sheet__error" role="alert">{error}</p> : null}
          <Button type="submit" disabled={submitting}>{submitting ? '提交中...' : '提交退款申请'}</Button>
        </form>
      </div>

      {!compact && visibleRefunds.length === 0 ? <p className="dashboard-page__empty">暂无退款记录</p> : null}
      {!compact && visibleRefunds.length > 0 ? (
        <div className="dashboard-page__list" role="list" aria-label="退款列表">
          {visibleRefunds.map((refund) => (
            <article className="dashboard-page__item" key={refund.id} role="listitem" aria-label={`${refund.orderNo} ${refund.refundNo ?? ''}`.trim()}>
              <div className="dashboard-page__item-main">
                <h3>{refund.reason}</h3>
                {refund.resourceSlug ? (
                  <SupportEntityLink
                    kind="resource"
                    to={`/resources/${encodeURIComponent(refund.resourceSlug)}`}
                    label="关联资源"
                    value={refund.resourceTitle || '查看资源'}
                  />
                ) : null}
                <SupportEntityLink
                  kind="order"
                  to={`/orders/${encodeURIComponent(refund.orderNo)}`}
                  label="关联订单"
                  value={refund.orderNo}
                />
                {refund.refundNo ? <p>{refund.refundNo}</p> : null}
                {refund.detail ? <p>{refund.detail}</p> : null}
                <p>当前阶段：{refund.currentStage}</p>
                <p>下一步：{refund.nextStep}</p>
                {refund.createdAt ? <small>{formatDateTime(refund.createdAt)}</small> : null}
              </div>
              <div className="dashboard-page__item-action">
                {typeof refund.amount === 'number' ? (
                  <strong>
                    {refund.amount} 星币
                    {Number(refund.checkInCoinAmount ?? 0) > 0 ? ` + ${refund.checkInCoinAmount} 签到币` : ''}
                  </strong>
                ) : null}
                <span className="dashboard-page__badge">{refundStatusLabel(refund.status)}</span>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
