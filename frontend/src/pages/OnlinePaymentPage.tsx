import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchOrderStatus, type OrderStatusResult } from '../features/purchase/orderApi';
import {
  createYipayPayment,
  fetchOnlinePaymentChannels,
  type OnlinePaymentChannel,
} from '../entities/payment/api';
import { formatPriceAsStars } from '../shared/format/stars';
import { Button } from '../shared/ui/Button';
import { Card } from '../shared/ui/Card';
import { PageState } from '../shared/ui/PageState';
import { createApiError } from '../shared/api/http';
import './OnlinePaymentPage.css';

function isPaidStatus(status?: string) {
  return status === 'Paid' || status === 'paid';
}

export default function OnlinePaymentPage() {
  const { orderNo = '' } = useParams();
  const [order, setOrder] = useState<OrderStatusResult | null>(null);
  const [channels, setChannels] = useState<OnlinePaymentChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    fetchOrderStatus(orderNo)
      .then(async (nextOrder) => {
        const nextChannels = await fetchOnlinePaymentChannels(nextOrder.type === 'Membership' ? 'Membership' : nextOrder.type === 'Recharge' ? 'Recharge' : 'Resource');
        if (!active) return;
        setOrder(nextOrder);
        setChannels(nextChannels);
      })
      .catch((reason: unknown) => {
        if (active) setError(createApiError(reason).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [orderNo]);

  async function handlePay(channel: OnlinePaymentChannel) {
    if (!order || paying) return;
    setPaying(channel.code);
    setError('');
    try {
      const result = await createYipayPayment(order.orderNo, channel.code);
      window.location.assign(result.payUrl);
    } catch (reason: unknown) {
      setError(createApiError(reason).message);
      setPaying(null);
    }
  }

  if (loading) {
    return <PageState variant="loading" title="支付方式加载中" description="正在确认订单与在线支付通道" />;
  }

  if (error && !order) {
    return <PageState variant="error" title="无法发起支付" description={error} />;
  }

  if (!order) {
    return <PageState variant="error" title="订单不存在" description="请返回订单列表确认订单状态" />;
  }

  const isRecharge = order.type === 'Recharge';
  if (isPaidStatus(order.status)) {
    return (
      <main className="online-payment-page">
        <Card className="online-payment-page__card">
          <p className="page-eyebrow">{isRecharge ? '充值完成' : '支付完成'}</p>
          <h1>{isRecharge ? '星币已到账' : '订单已支付'}</h1>
          <p>{isRecharge ? `充值订单 ${order.orderNo} 已完成，星币已到账。` : `订单 ${order.orderNo} 已完成支付。`}</p>
          <Link className="online-payment-page__primary" to={isRecharge ? '/recharge' : `/orders/${encodeURIComponent(order.orderNo)}`}>
            {isRecharge ? '继续充值' : '查看订单详情'}
          </Link>
        </Card>
      </main>
    );
  }

  return (
    <main className="online-payment-page">
      <Card className="online-payment-page__card">
        <p className="page-eyebrow">{isRecharge ? '星币充值' : '在线支付'}</p>
        <h1>{order.title || '订单支付'}</h1>
        <p className="online-payment-page__order-no">{order.orderNo}</p>
        <div className="online-payment-page__amount">
          <span>{isRecharge ? '充值金额' : '应付金额'}</span>
          <strong>{isRecharge ? `¥${Number(order.payableAmount ?? 0).toFixed(2)}` : formatPriceAsStars(order.payableAmount)}</strong>
        </div>
        <p className="online-payment-page__note">
          {isRecharge
            ? '选择支付方式后将跳转到易支付页面，支付成功后星币即时到账。充值比例为 1 CNY = 1 星币。'
            : '选择支付方式后将跳转到易支付页面，支付完成后会自动返回。在线支付按 1 CNY = 1 星币折算。'}
        </p>

        {channels.length > 0 ? (
          <div className="online-payment-page__channels" role="list" aria-label="在线支付方式">
            {channels.map((channel) => (
              <Button
                key={channel.id}
                type="button"
                variant="member"
                className={channel.code === 'alipay'
                  ? 'online-payment-channel--alipay'
                  : channel.code === 'wechatpay' || channel.code === 'wxpay'
                    ? 'online-payment-channel--wechat'
                    : ''}
                disabled={Boolean(paying)}
                onClick={() => void handlePay(channel)}
              >
                {paying === channel.code ? '正在跳转…' : `使用${channel.name}`}
              </Button>
            ))}
          </div>
        ) : (
          <p className="online-payment-page__state" role="status">
            在线支付暂未开通，请返回订单使用余额支付或联系客服。
          </p>
        )}

        {error ? <p className="online-payment-page__error" role="alert">{error}</p> : null}
        <Link className="online-payment-page__secondary" to={`/orders/${encodeURIComponent(order.orderNo)}`}>
          返回订单详情
        </Link>
      </Card>
    </main>
  );
}
