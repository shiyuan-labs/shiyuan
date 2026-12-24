import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchOrderStatus, type OrderStatusResult } from '../features/purchase/orderApi';
import { Card } from '../shared/ui/Card';
import { PageState } from '../shared/ui/PageState';
import { createApiError } from '../shared/api/http';
import './OnlinePaymentPage.css';

const POLL_INTERVAL = 2000;
const MAX_ATTEMPTS = 15;

export default function PaymentReturnPage() {
  const [searchParams] = useSearchParams();
  const orderNo = searchParams.get('orderNo') ?? searchParams.get('out_trade_no') ?? '';
  const [order, setOrder] = useState<OrderStatusResult | null>(null);
  const [error, setError] = useState('');
  const [attempts, setAttempts] = useState(0);
  const attemptsRef = useRef(0);

  useEffect(() => {
    if (!orderNo) {
      setError('未找到订单号');
      return;
    }

    let active = true;
    attemptsRef.current = 0;

    const check = async () => {
      try {
        const nextOrder = await fetchOrderStatus(orderNo);
        if (!active) return;
        setOrder(nextOrder);
        setError('');
        if (nextOrder.status === 'Paid') return;
      } catch (reason: unknown) {
        if (active) setError(createApiError(reason).message);
      }

      attemptsRef.current += 1;
      setAttempts(attemptsRef.current);
      if (attemptsRef.current < MAX_ATTEMPTS) {
        window.setTimeout(check, POLL_INTERVAL);
      }
    };

    void check();
    return () => {
      active = false;
    };
  }, [orderNo]);

  if (!orderNo) {
    return <PageState variant="error" title="支付结果未知" description="未找到订单号，请返回订单列表查看" />;
  }

  if (order?.status === 'Paid') {
    const isRecharge = order.type === 'Recharge';
    return (
      <main className="online-payment-page">
        <Card className="online-payment-page__card">
          <p className="page-eyebrow">{isRecharge ? '充值完成' : '支付完成'}</p>
          <h1>{isRecharge ? '星币已到账' : '支付成功'}</h1>
          <p>{isRecharge ? `充值订单 ${order.orderNo} 已完成，星币已到账。` : `订单 ${order.orderNo} 已完成支付，交付内容已同步更新。`}</p>
          <Link className="online-payment-page__primary" to={isRecharge ? '/recharge' : `/orders/${encodeURIComponent(order.orderNo)}`}>
            {isRecharge ? '继续充值' : '查看订单详情'}
          </Link>
        </Card>
      </main>
    );
  }

  if (!order && error) {
    return <PageState variant="error" title="支付结果查询失败" description={error} />;
  }

  return (
    <main className="online-payment-page">
      <Card className="online-payment-page__card">
        <p className="page-eyebrow">支付结果</p>
        <h1>正在确认支付结果</h1>
        <p>订单 {orderNo} 正在等待支付平台回调，请稍候。</p>
        <p className="online-payment-page__note">
          {order?.status === 'Pending' ? '支付平台确认后订单会自动变为已支付，无需重复付款。' : '如果已完成付款，请稍后刷新订单详情。'}
        </p>
        {attempts >= MAX_ATTEMPTS ? (
          <p className="online-payment-page__state" role="status">
            支付结果确认较慢，请前往订单详情刷新查看。
          </p>
        ) : null}
        <Link className="online-payment-page__primary" to={`/orders/${encodeURIComponent(orderNo)}`}>
          查看订单详情
        </Link>
        <Link className="online-payment-page__secondary" to="/">
          返回首页
        </Link>
      </Card>
    </main>
  );
}
