import { Alert, App, Button, Card, Descriptions, Grid, Input, Modal, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import type { AdminOrder, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';
import {
  OrderDetailDescriptions,
  formatOrderDate as formatDate,
  formatOrderMoney as formatMoney,
  orderResourceNames as resourceNames,
  orderStatusColor as statusColor,
  orderStatusLabel as statusLabel,
  orderTypeLabel as typeLabel,
} from '../components/OrderDetailDescriptions';

export function OrdersPage() {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [detailOrder, setDetailOrder] = useState<AdminOrder | null>(null);
  const [refundOrder, setRefundOrder] = useState<AdminOrder | null>(null);
  const [refundNote, setRefundNote] = useState('');

  const ordersQuery = useQuery({
    queryKey: ['admin-orders', page, pageSize, search, status],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      return apiRequest<PagedResult<AdminOrder>>(`/admin/orders?${params.toString()}`);
    },
  });

  const cancel = useMutation({
    mutationFn: async (orderNo: string) => apiRequest(`/admin/orders/${orderNo}/cancel`, { method: 'POST' }),
    onSuccess: async () => {
      message.success('订单已取消');
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const refund = useMutation({
    mutationFn: async ({ orderNo, note }: { orderNo: string; note: string }) =>
      apiRequest<{ status?: string }>(`/admin/orders/${encodeURIComponent(orderNo)}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason: '后台快捷退款', adminNote: note }),
      }),
    onSuccess: async (result) => {
      if (result.status === 'ExternalRefunded') {
        message.success('外部渠道退款成功，订单与权益已撤销，未增加星币余额');
      } else if (result.status === 'ExternalRefundFailed') {
        message.warning('外部渠道自动退款失败，请到退款管理中重试或手动登记退款单号');
      } else if (result.status === 'AwaitingExternalRefund') {
        message.info('已登记外部退款，请在退款管理中执行退款或填写渠道退款单号');
      } else {
        message.success('退款已原路退回用户钱包');
      }
      setRefundOrder(null);
      setRefundNote('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-refunds'] }),
      ]);
    },
    onError: (error: Error) => message.error(error.message),
  });

  const columns: ColumnsType<AdminOrder> = [
    { title: '订单号', dataIndex: 'orderNo', width: 210, render: (value: string) => <Typography.Text copyable>{value}</Typography.Text> },
    { title: '用户', width: 180, render: (_, order) => <div><div>{order.userName || '—'}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{order.userEmail || ''}</Typography.Text></div> },
    { title: '标题', dataIndex: 'title', ellipsis: true },
    { title: '类型', dataIndex: 'type', width: 100, render: (value?: string) => typeLabel(value) },
    { title: '状态', dataIndex: 'status', width: 110, render: (value: string) => <Tag color={statusColor(value)}>{statusLabel(value)}</Tag> },
    { title: '应付', dataIndex: 'payableAmount', width: 110, align: 'right', render: (value: number) => formatMoney(value) },
    { title: '优惠券', dataIndex: 'couponCode', width: 110, render: (value?: string) => value || '—' },
    { title: '创建时间', dataIndex: 'createdAt', width: 180, render: formatDate },
    {
      title: '操作',
      width: 250,
      fixed: 'right',
      render: (_, order) => (
        <Space size={4} wrap>
          <Button size="small" onClick={() => setDetailOrder(order)}>查看详情</Button>
          {order.status === 'Pending' ? (
            <Popconfirm title="确认取消该订单？" onConfirm={() => cancel.mutate(order.orderNo)}>
              <Button size="small" danger loading={cancel.isPending}>取消</Button>
            </Popconfirm>
          ) : null}
          {order.status === 'Paid' ? (
            <Button size="small" danger onClick={() => { setRefundOrder(order); setRefundNote(''); }}>退款</Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>订单管理</h1><p>支持查看订单明细与设备信息；已支付订单可在这里快捷退款。退款审核只处理用户主动提交的退款申请。</p></div>
      </div>
      {ordersQuery.error ? <Alert type="error" showIcon message={ordersQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索订单号或标题" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 260 }} />
            <Select allowClear placeholder="全部状态" value={status} onChange={(value) => { setStatus(value); setPage(1); }} style={{ width: 130 }} options={['Pending', 'Paid', 'Cancelled', 'Refunded'].map((value) => ({ value, label: statusLabel(value) }))} />
            <Typography.Text type="secondary">共 {ordersQuery.data?.total ?? 0} 笔</Typography.Text>
          </Space>
        </div>
        {isMobile ? (
          <div className="admin-mobile-records" aria-label="订单列表">
            {(ordersQuery.data?.items ?? []).map((order) => (
              <Card key={order.orderNo} size="small" className="admin-mobile-record" loading={ordersQuery.isLoading}>
                <div className="admin-mobile-record__head">
                  <Typography.Text copyable className="admin-mobile-record__mono">{order.orderNo}</Typography.Text>
                  <Tag color={statusColor(order.status)}>{statusLabel(order.status)}</Tag>
                </div>
                <strong className="admin-mobile-record__title">{order.title}</strong>
                <div className="admin-mobile-record__meta">
                  <span>{order.userName || '—'}</span>
                  <span>{order.userEmail || ''}</span>
                </div>
                <div className="admin-mobile-record__meta">
                  <span>类型 {typeLabel(order.type)}</span>
                  <span>应付 {formatMoney(order.payableAmount)}</span>
                  <span>{formatDate(order.createdAt)}</span>
                </div>
                <Space size={6} wrap>
                  <Button size="small" onClick={() => setDetailOrder(order)}>查看详情</Button>
                  {order.status === 'Pending' ? (
                    <Popconfirm title="确认取消该订单？" onConfirm={() => cancel.mutate(order.orderNo)}>
                      <Button size="small" danger loading={cancel.isPending}>取消</Button>
                    </Popconfirm>
                  ) : null}
                  {order.status === 'Paid' ? (
                    <Button size="small" danger onClick={() => { setRefundOrder(order); setRefundNote(''); }}>退款</Button>
                  ) : null}
                </Space>
              </Card>
            ))}
            {!ordersQuery.isLoading && (ordersQuery.data?.items.length ?? 0) === 0 ? <Typography.Text type="secondary">没有匹配的订单</Typography.Text> : null}
          </div>
        ) : (
          <Table<AdminOrder>
            rowKey="orderNo"
            loading={ordersQuery.isLoading}
            columns={columns}
            dataSource={ordersQuery.data?.items ?? []}
            pagination={false}
            scroll={{ x: 1350 }}
          />
        )}
        <ServerPager page={page} pageSize={pageSize} total={ordersQuery.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal
        open={Boolean(detailOrder)}
        title={detailOrder ? `订单详情 · ${detailOrder.orderNo}` : '订单详情'}
        width={780}
        footer={detailOrder?.status === 'Paid' ? [
          <Button key="close" onClick={() => setDetailOrder(null)}>关闭</Button>,
          <Button key="refund" danger onClick={() => { setRefundOrder(detailOrder); setDetailOrder(null); setRefundNote(''); }}>快捷退款</Button>,
        ] : <Button onClick={() => setDetailOrder(null)}>关闭</Button>}
        onCancel={() => setDetailOrder(null)}
      >
        {detailOrder ? (
          <OrderDetailDescriptions order={detailOrder} />
        ) : null}
      </Modal>

      <Modal
        open={Boolean(refundOrder)}
        title={refundOrder ? `快捷退款 · ${refundOrder.orderNo}` : '快捷退款'}
        okText="确认退款"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        confirmLoading={refund.isPending}
        onOk={() => { if (refundOrder) refund.mutate({ orderNo: refundOrder.orderNo, note: refundNote }); }}
        onCancel={() => { if (!refund.isPending) { setRefundOrder(null); setRefundNote(''); } }}
      >
        {refundOrder ? (
          <div style={{ display: 'grid', gap: 12 }}>
            <Alert
              type="warning"
              showIcon
              message="钱包支付将退回星币，外部支付不会增加星币余额"
              description="钱包退款会立即撤销交付/会员权益；外部支付会等待渠道退款完成，需在退款管理中登记渠道退款单号后再撤销权益。"
            />
            <Descriptions size="small" column={1} items={[
              { key: 'order', label: '订单号', children: refundOrder.orderNo },
              { key: 'user', label: '用户', children: `${refundOrder.userName || '—'}${refundOrder.userId ? `（ID ${refundOrder.userId}）` : ''}` },
              { key: 'title', label: '内容', children: resourceNames(refundOrder) },
              { key: 'amount', label: '退款金额', children: <Typography.Text strong>{formatMoney(refundOrder.payableAmount)}</Typography.Text> },
              ...(Number(refundOrder.checkInCoinUsed ?? 0) > 0 ? [
                { key: 'checkInCoin', label: '其中签到币', children: formatMoney(refundOrder.checkInCoinUsed) },
                { key: 'starRefund', label: '其中星币', children: formatMoney(Number(refundOrder.payableAmount) - Number(refundOrder.checkInCoinUsed ?? 0)) },
              ] : []),
            ]} />
            <Input.TextArea
              rows={3}
              maxLength={200}
              showCount
              placeholder="退款备注（可选，会写入审计日志）"
              value={refundNote}
              onChange={(event) => setRefundNote(event.target.value)}
            />
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
