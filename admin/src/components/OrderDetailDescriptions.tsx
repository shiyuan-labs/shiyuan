import { Descriptions, Tag, Typography } from 'antd';
import type { AdminOrder } from '../api/types';

export function orderStatusColor(status: string) {
  if (status === 'Paid') return 'green';
  if (status === 'Pending') return 'gold';
  if (status === 'Refunded') return 'red';
  return 'default';
}

export function orderStatusLabel(status: string) {
  return ({ Pending: '待支付', Paid: '已支付', Cancelled: '已取消', Refunded: '已退款', Refunding: '退款中' } as Record<string, string>)[status] ?? status;
}

export function orderTypeLabel(type?: string) {
  if (type === 'Membership') return '会员';
  if (type === 'Recharge') return '星币充值';
  return '资源';
}

export function formatOrderDate(value?: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

export function formatOrderMoney(value?: number) {
  return Number(value ?? 0).toFixed(2);
}

export function orderDeviceModelLabel(value?: string | null) {
  if (!value || /^(k|wv)$/i.test(value.trim())) return 'Android 设备（浏览器已隐藏具体型号）';
  return value;
}

export function orderLocationMapUrl(location?: string) {
  if (!location) return null;
  const [latitude, longitude] = location.split(',').map((part) => Number(part.trim()));
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return `https://uri.amap.com/marker?position=${longitude},${latitude}&name=${encodeURIComponent('订单位置')}&src=src.best&coordinate=gaode&callnative=1`;
}

export function orderResourceNames(order: AdminOrder) {
  const names = (order.items ?? []).map((item) => item.snapshotTitle).filter(Boolean);
  if (names.length === 0) return order.title;
  if (names.length === 1) return names[0];
  return `${order.title}（${names.join('、')}）`;
}

export function OrderDetailDescriptions({ order }: { order: AdminOrder }) {
  return (
    <Descriptions bordered size="small" column={2} items={[
      { key: 'user', label: '用户', children: order.userName || '—' },
      { key: 'userId', label: '用户 ID', children: order.userId ?? '—' },
      { key: 'orderNo', label: '订单号', children: <Typography.Text copyable>{order.orderNo}</Typography.Text> },
      { key: 'orderId', label: '订单 ID', children: order.id ?? '—' },
      { key: 'createdAt', label: '下单时间', children: formatOrderDate(order.createdAt) },
      { key: 'paidAt', label: '支付时间', children: formatOrderDate(order.paidAt) },
      { key: 'type', label: '下单类型', children: orderTypeLabel(order.type) },
      { key: 'status', label: '订单状态', children: <Tag color={orderStatusColor(order.status)}>{orderStatusLabel(order.status)}</Tag> },
      { key: 'resources', label: '资源名称', span: 2, children: orderResourceNames(order) },
      { key: 'original', label: '应付', children: formatOrderMoney(order.originalAmount ?? order.payableAmount) },
      { key: 'coupon', label: '优惠券', children: order.couponCode || '未使用' },
      { key: 'discount', label: '优惠金额', children: formatOrderMoney(order.discountAmount) },
      { key: 'paid', label: '订单金额（扣除优惠券）', children: <Typography.Text strong>{formatOrderMoney(order.payableAmount)}</Typography.Text> },
      ...(Number(order.checkInCoinUsed ?? 0) > 0 ? [
        { key: 'checkInCoin', label: '签到币抵扣', children: formatOrderMoney(order.checkInCoinUsed) },
        { key: 'starPaid', label: '实付星币', children: formatOrderMoney(Number(order.payableAmount) - Number(order.checkInCoinUsed ?? 0)) },
      ] : []),
      { key: 'ip', label: '下单 IP', children: order.clientIp || '未记录' },
      { key: 'device', label: '设备型号', children: orderDeviceModelLabel(order.deviceModel) || '未记录' },
      { key: 'fingerprint', label: '设备指纹', children: order.deviceFingerprint ? <Typography.Text code copyable>{order.deviceFingerprint}</Typography.Text> : '未获取' },
      {
        key: 'location',
        label: '定位',
        children: order.location ? (
          <span>
            {order.location}
            {orderLocationMapUrl(order.location) ? (
              <a href={orderLocationMapUrl(order.location)!} target="_blank" rel="noreferrer" style={{ marginLeft: 8 }}>
                查看地图
              </a>
            ) : null}
          </span>
        ) : (order.locationConsent ? '已授权，但未获取到定位（需 HTTPS 且允许浏览器定位权限）' : '未授权')
      },
      { key: 'locationConsent', label: '位置授权', children: order.locationConsent ? '已同意' : '未同意' },
      { key: 'items', label: '订单条目', span: 2, children: (order.items ?? []).length ? (
        <div style={{ display: 'grid', gap: 4 }}>
          {(order.items ?? []).map((item) => (
            <span key={item.id}>{item.snapshotTitle} × {item.quantity} · {formatOrderMoney(item.price)}</span>
          ))}
        </div>
      ) : order.title },
    ]} />
  );
}
