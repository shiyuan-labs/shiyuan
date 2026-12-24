import { Alert, App, Button, Card, Descriptions, Divider, Grid, Input, Modal, Select, Space, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import type { AdminRefund, AdminRefundRelated, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';
import { OrderDetailDescriptions, formatOrderMoney } from '../components/OrderDetailDescriptions';

type ActionState = { refund: AdminRefund; status: 'Approved' | 'Rejected' } | null;
type ExternalActionState = { refund: AdminRefund; mode: 'complete' | 'fail' } | null;

const REFUND_STATUS_OPTIONS = ['Pending', 'Approved', 'Rejected', 'AwaitingExternalRefund', 'ExternalRefunded', 'ExternalRefundFailed'];

function statusColor(status: string) {
  if (status === 'Approved' || status === 'ExternalRefunded') return 'green';
  if (status === 'Rejected' || status === 'ExternalRefundFailed') return 'red';
  return 'gold';
}

const refundStatusLabels: Record<string, string> = {
  Pending: '待审核',
  Approved: '已通过（钱包已退）',
  Rejected: '已拒绝',
  AwaitingExternalRefund: '待外部退款',
  ExternalRefunded: '外部已退款',
  ExternalRefundFailed: '外部退款失败',
};

function refundSla(refund: AdminRefund) {
  if (refund.processedAt) {
    const hours = Math.max(0, (new Date(refund.processedAt).getTime() - new Date(refund.createdAt).getTime()) / 3600000);
    return <Tag color="green">{hours < 1 ? '1 小时内处理' : `${Math.round(hours)} 小时处理`}</Tag>;
  }
  if (refund.status !== 'Pending') return <Tag>已处理</Tag>;
  const due = new Date(refund.createdAt).getTime() + 24 * 3600000;
  if (Date.now() > due) return <Tag color="red">已超时</Tag>;
  const remaining = Math.max(1, Math.ceil((due - Date.now()) / 3600000));
  return <Tag color="blue">剩余 {remaining}h</Tag>;
}

export function RefundsPage() {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const queryClient = useQueryClient();
  const [action, setAction] = useState<ActionState>(null);
  const [externalAction, setExternalAction] = useState<ExternalActionState>(null);
  const [relatedRefund, setRelatedRefund] = useState<AdminRefund | null>(null);
  const [note, setNote] = useState('');
  const [providerRefundNo, setProviderRefundNo] = useState('');
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const orderNoFilter = searchParams.get('orderNo')?.trim() ?? '';
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-refunds', page, pageSize, status, orderNoFilter],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (status) params.set('status', status);
      if (orderNoFilter) params.set('orderNo', orderNoFilter);
      return apiRequest<PagedResult<AdminRefund>>(`/admin/refunds?${params.toString()}`);
    },
  });

  React.useEffect(() => { setPage(1); }, [orderNoFilter]);
  const relatedQuery = useQuery({
    queryKey: ['admin-refund-related', relatedRefund?.id],
    queryFn: () => apiRequest<AdminRefundRelated>(`/admin/refunds/${relatedRefund!.id}/related`),
    enabled: Boolean(relatedRefund),
  });


  const review = useMutation({
    mutationFn: async (input: { refund: AdminRefund; status: 'Approved' | 'Rejected'; note: string }) =>
      apiRequest<AdminRefund>(`/admin/refunds/${input.refund.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: input.status, adminNote: input.note }),
      }),
    onSuccess: async (updated) => {
      if (updated.status === 'ExternalRefunded') {
        message.success('渠道退款成功，订单与权益已撤销，未增加星币余额');
      } else if (updated.status === 'ExternalRefundFailed') {
        message.warning('已批准，但渠道自动退款失败；可重试或手动登记渠道退款单号');
      } else if (updated.status === 'AwaitingExternalRefund') {
        message.info('已批准；该渠道需手动登记渠道退款单号，或点击“执行退款”重试');
      } else if (updated.status === 'Rejected') {
        message.success('退款已拒绝');
      } else {
        message.success('退款已通过，钱包流水已生成');
      }
      setAction(null);
      setNote('');
      await queryClient.invalidateQueries({ queryKey: ['admin-refunds'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (mutationError: Error) => {
      message.error(mutationError.message);
    },
  });

  const executeExternalRefund = useMutation({
    mutationFn: async (refund: AdminRefund) =>
      apiRequest<AdminRefund>(`/admin/refunds/${refund.id}/external-refund/execute`, {
        method: 'POST',
      }),
    onSuccess: async (updated) => {
      if (updated.status === 'ExternalRefunded') {
        message.success('渠道退款成功，订单与权益已撤销，未增加星币余额');
      } else if (updated.status === 'ExternalRefundFailed') {
        message.warning('渠道退款失败，请核实后重试或手动登记渠道退款单号');
      } else {
        message.info('退款状态已更新');
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-refunds'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (mutationError: Error) => message.error(mutationError.message),
  });

  const completeExternalRefund = useMutation({
    mutationFn: async (input: { refund: AdminRefund; providerRefundNo: string; note: string }) =>
      apiRequest(`/admin/refunds/${input.refund.id}/external-refund`, {
        method: 'POST',
        body: JSON.stringify({ providerRefundNo: input.providerRefundNo, adminNote: input.note }),
      }),
    onSuccess: async () => {
      message.success('外部退款已登记，订单与权益已撤销');
      setExternalAction(null);
      setProviderRefundNo('');
      setNote('');
      await queryClient.invalidateQueries({ queryKey: ['admin-refunds'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (mutationError: Error) => message.error(mutationError.message),
  });

  const failExternalRefund = useMutation({
    mutationFn: async (input: { refund: AdminRefund; note: string }) =>
      apiRequest(`/admin/refunds/${input.refund.id}/external-failed`, {
        method: 'POST',
        body: JSON.stringify({ adminNote: input.note }),
      }),
    onSuccess: async () => {
      message.success('已标记为外部退款失败');
      setExternalAction(null);
      setNote('');
      await queryClient.invalidateQueries({ queryKey: ['admin-refunds'] });
    },
    onError: (mutationError: Error) => message.error(mutationError.message),
  });

  const columns: ColumnsType<AdminRefund> = [
    { title: '退款单', dataIndex: 'id', width: 90 },
    { title: '关联资源/订单', width: 240, render: (_, refund) => <div>{refund.resourceSlug || refund.resourceTitle ? <Button type="link" size="small" style={{ padding: 0, height: 'auto' }} onClick={() => setRelatedRefund(refund)}>{refund.resourceTitle || '查看资源'}</Button> : null}{refund.orderNo ? <div><Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 12 }} onClick={() => setRelatedRefund(refund)}>{refund.orderNo}</Button></div> : null}</div> },
    { title: '状态', dataIndex: 'status', width: 130, render: (value: string) => <Tag color={statusColor(value)}>{refundStatusLabels[value] ?? value}</Tag> },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 140,
      align: 'right',
      render: (value: number, refund) => (
        <div>
          <div>{Number(value).toFixed(2)} 星币</div>
          {Number(refund.checkInCoinAmount ?? 0) > 0 ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>+ {Number(refund.checkInCoinAmount).toFixed(2)} 签到币</Typography.Text> : null}
          {refund.refundMethod === 'External' ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>¥{Number(refund.refundCny ?? 0).toFixed(2)}</Typography.Text> : null}
        </div>
      ),
    },
    { title: '退款方式', dataIndex: 'refundMethod', width: 110, render: (value: string | undefined) => value === 'External' ? <Tag color="blue">外部支付</Tag> : <Tag>钱包</Tag> },
    { title: '渠道退款单号', dataIndex: 'providerRefundNo', width: 180, ellipsis: true, render: (value: string | null | undefined) => value || <span style={{ color: '#bfbfbf' }}>—</span> },
    { title: '原因', dataIndex: 'reason', ellipsis: true },
    { title: '处理时限', width: 120, render: (_, refund) => refundSla(refund) },
    { title: '申请时间', dataIndex: 'createdAt', width: 180, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
    {
      title: '操作',
      width: 150,
      render: (_, refund) => {
        if (refund.status === 'Pending') {
          return (
            <Space>
              <Button size="small" type="primary" onClick={() => { setAction({ refund, status: 'Approved' }); setNote(''); }}>通过</Button>
              <Button size="small" danger onClick={() => { setAction({ refund, status: 'Rejected' }); setNote(''); }}>拒绝</Button>
            </Space>
          );
        }
        if (refund.status === 'AwaitingExternalRefund' || refund.status === 'ExternalRefundFailed') {
          return (
            <Space direction="vertical" size={4}>
              <Button
                size="small"
                type="primary"
                loading={executeExternalRefund.isPending && executeExternalRefund.variables?.id === refund.id}
                onClick={() => executeExternalRefund.mutate(refund)}
              >执行退款</Button>
              <Button size="small" onClick={() => { setExternalAction({ refund, mode: 'complete' }); setProviderRefundNo(refund.providerRefundNo ?? ''); setNote(''); }}>登记退款</Button>
              <Button size="small" danger onClick={() => { setExternalAction({ refund, mode: 'fail' }); setNote(''); }}>标记失败</Button>
            </Space>
          );
        }
        return <span style={{ color: '#8c8c8c' }}>已处理</span>;
      },
    },
  ];

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>退款管理</h1><p>审批即执行：钱包支付退回星币并停用交付；外部支付需在渠道退款完成后登记渠道退款单号，再撤销订单权益。</p></div>
      </div>
      {error ? <Alert type="error" showIcon message={error.message} style={{ marginBottom: 16 }} /> : null}
      {orderNoFilter ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message={<Space>仅显示订单 {orderNoFilter} 的退款 <Button size="small" onClick={() => navigate('/refunds')}>清除筛选</Button></Space>}
        />
      ) : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Select allowClear placeholder="全部状态" value={status} onChange={(value) => { setStatus(value); setPage(1); }} style={{ width: 140 }} options={REFUND_STATUS_OPTIONS.map((value) => ({ value, label: refundStatusLabels[value] }))} />
            <Typography.Text type="secondary">共 {data?.total ?? 0} 条退款</Typography.Text>
          </Space>
        </div>
        {isMobile ? (
          <div className="admin-mobile-records" aria-label="退款列表">
            {(data?.items ?? []).map((refund) => (
              <Card key={refund.id} size="small" className="admin-mobile-record" loading={isLoading}>
                <div className="admin-mobile-record__head">
                  <strong>退款 #{refund.id}</strong>
                  <Tag color={statusColor(refund.status)}>{refundStatusLabels[refund.status] ?? refund.status}</Tag>
                </div>
                <strong className="admin-mobile-record__title">{refund.reason}</strong>
                <div className="admin-mobile-record__meta">
                  {refund.resourceSlug || refund.resourceTitle ? <Button type="link" size="small" style={{ padding: 0, height: 'auto' }} onClick={() => setRelatedRefund(refund)}>{refund.resourceTitle || '查看资源'}</Button> : null}
                  {refund.orderNo ? <Button type="link" size="small" style={{ padding: 0, height: 'auto' }} onClick={() => setRelatedRefund(refund)}>{refund.orderNo}</Button> : null}
                </div>
                <div className="admin-mobile-record__meta">
                  <span>金额 {Number(refund.amount).toFixed(2)} 星币{Number(refund.checkInCoinAmount ?? 0) > 0 ? ` + ${Number(refund.checkInCoinAmount).toFixed(2)} 签到币` : ''}{refund.refundMethod === 'External' ? ` / ¥${Number(refund.refundCny ?? 0).toFixed(2)}` : ''}</span>
                  <span>{new Date(refund.createdAt).toLocaleString('zh-CN', { hour12: false })}</span>
                </div>
                {refund.providerRefundNo ? <div className="admin-mobile-record__meta"><span>渠道退款单号 {refund.providerRefundNo}</span></div> : null}
                {refund.status === 'Pending' ? (
                  <Space wrap>
                    <Button size="small" type="primary" onClick={() => { setAction({ refund, status: 'Approved' }); setNote(''); }}>通过</Button>
                    <Button size="small" danger onClick={() => { setAction({ refund, status: 'Rejected' }); setNote(''); }}>拒绝</Button>
                  </Space>
                ) : refund.status === 'AwaitingExternalRefund' || refund.status === 'ExternalRefundFailed' ? (
                  <Space wrap>
                    <Button size="small" type="primary" loading={executeExternalRefund.isPending && executeExternalRefund.variables?.id === refund.id} onClick={() => executeExternalRefund.mutate(refund)}>执行退款</Button>
                    <Button size="small" onClick={() => { setExternalAction({ refund, mode: 'complete' }); setProviderRefundNo(refund.providerRefundNo ?? ''); setNote(''); }}>登记退款</Button>
                    <Button size="small" danger onClick={() => { setExternalAction({ refund, mode: 'fail' }); setNote(''); }}>标记失败</Button>
                  </Space>
                ) : <Typography.Text type="secondary">已处理</Typography.Text>}
              </Card>
            ))}
            {!isLoading && (data?.items.length ?? 0) === 0 ? <Typography.Text type="secondary">没有匹配的退款</Typography.Text> : null}
          </div>
        ) : (
          <Table<AdminRefund>
            rowKey="id"
            loading={isLoading}
            columns={columns}
            dataSource={data?.items ?? []}
            pagination={false}
            scroll={{ x: 1080 }}
          />
        )}
        <ServerPager page={page} pageSize={pageSize} total={data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal
        open={Boolean(action)}
        title={action?.status === 'Approved' ? `通过退款 #${action.refund.id}` : `拒绝退款 #${action?.refund.id ?? ''}`}
        okText={action?.status === 'Approved' ? '确认退款' : '确认拒绝'}
        cancelText="取消"
        confirmLoading={review.isPending}
        onCancel={() => { if (!review.isPending) { setAction(null); setNote(''); } }}
        onOk={() => {
          if (!action) return;
          if (note.trim().length < 2) {
            message.warning('请填写审批原因/备注（至少 2 个字）');
            return;
          }
          review.mutate({ refund: action.refund, status: action.status, note: note.trim() });
        }}
      >
        <p style={{ color: '#6c6c66', lineHeight: 1.7 }}>
          订单 {action?.refund.orderNo ?? '—'}，退款金额 {action?.refund.amount?.toFixed(2) ?? '0.00'} 星币{Number(action?.refund.checkInCoinAmount ?? 0) > 0 ? ` + ${Number(action?.refund.checkInCoinAmount).toFixed(2)} 签到币` : ''}。
          {action?.refund.refundMethod === 'External'
            ? ' 批准后系统会尝试调用易支付退款接口；失败可重试或手动登记渠道退款单号。'
            : ' 通过后退回星币钱包并撤销权益。'}
          该操作会记入审计日志。
        </p>
        <Input.TextArea
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="填写审批原因/备注"
          maxLength={200}
          showCount
        />
      </Modal>

      <Modal
        open={Boolean(externalAction)}
        title={externalAction?.mode === 'complete' ? `登记外部退款 #${externalAction.refund.id}` : `标记外部退款失败 #${externalAction?.refund.id ?? ''}`}
        okText={externalAction?.mode === 'complete' ? '确认已退款' : '确认失败'}
        cancelText="取消"
        okButtonProps={{ danger: externalAction?.mode === 'fail' }}
        confirmLoading={completeExternalRefund.isPending || failExternalRefund.isPending}
        onCancel={() => { if (!completeExternalRefund.isPending && !failExternalRefund.isPending) { setExternalAction(null); setProviderRefundNo(''); setNote(''); } }}
        onOk={() => {
          if (!externalAction) return;
          if (externalAction.mode === 'complete') {
            if (!providerRefundNo.trim()) {
              message.warning('请填写支付渠道返回的退款单号');
              return;
            }
            completeExternalRefund.mutate({ refund: externalAction.refund, providerRefundNo: providerRefundNo.trim(), note: note.trim() });
            return;
          }
          if (note.trim().length < 2) {
            message.warning('请填写失败原因（至少 2 个字）');
            return;
          }
          failExternalRefund.mutate({ refund: externalAction.refund, note: note.trim() });
        }}
      >
        {externalAction?.mode === 'complete' ? (
          <>
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="登记后订单将关闭、交付权益将撤销，且不会增加星币余额。"
              description={`订单 ${externalAction.refund.orderNo ?? '—'}，退款金额 ¥${Number(externalAction.refund.refundCny ?? 0).toFixed(2)} CNY（${Number(externalAction.refund.amount).toFixed(2)} 星币等值）。`}
            />
            <Input
              value={providerRefundNo}
              onChange={(event) => setProviderRefundNo(event.target.value)}
              placeholder="支付渠道退款单号，必填"
              maxLength={120}
              showCount
              style={{ marginBottom: 12 }}
            />
          </>
        ) : (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            message="标记失败不会关闭订单或撤销权益，退款仍待处理，可稍后重新登记。"
          />
        )}
        <Input.TextArea
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={externalAction?.mode === 'complete' ? '外部退款备注（可选）' : '失败原因，必填'}
          maxLength={200}
          showCount
        />
      </Modal>

      <Modal
        open={Boolean(relatedRefund)}
        title="退款关联信息"
        width={860}
        footer={<Button onClick={() => setRelatedRefund(null)}>关闭</Button>}
        onCancel={() => setRelatedRefund(null)}
      >
        {relatedQuery.isLoading ? <div style={{ display: 'grid', placeItems: 'center', padding: 40 }}><Spin /></div> : null}
        {relatedQuery.error ? <Alert type="error" showIcon message={relatedQuery.error.message} /> : null}
        {relatedQuery.data ? (
          <div style={{ display: 'grid', gap: 16 }}>
            {relatedQuery.data.order ? <OrderDetailDescriptions order={relatedQuery.data.order} /> : <Alert type="warning" showIcon message="未找到关联订单" />}
            <Divider titlePlacement="left" plain>关联资源</Divider>
            {relatedQuery.data.resources.length === 0 ? <Typography.Text type="secondary">未找到关联资源</Typography.Text> : null}
            {relatedQuery.data.resources.map((resource) => (
              <Card key={resource.id} size="small">
                <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                  {resource.coverImage ? <img src={resource.coverImage} alt="" style={{ width: 96, height: 72, objectFit: 'cover', borderRadius: 8 }} /> : null}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Typography.Title level={5} style={{ margin: 0 }}>{resource.title}</Typography.Title>
                    <Typography.Text type="secondary">{resource.category || '未分类'} · /{resource.slug}</Typography.Text>
                    {resource.summary ? <Typography.Paragraph style={{ margin: '8px 0 0' }}>{resource.summary}</Typography.Paragraph> : null}
                    <Descriptions size="small" column={2} style={{ marginTop: 8 }} items={[
                      { key: 'price', label: '售价', children: formatOrderMoney(resource.price) },
                      { key: 'member', label: '会员价', children: formatOrderMoney(resource.memberPrice) },
                      { key: 'sales', label: '已售', children: resource.sales ?? 0 },
                      { key: 'inventory', label: '可用库存', children: resource.inventoryAvailable ?? 0 },
                      { key: 'status', label: '状态', children: resource.isActive === false ? <Tag color="red">已下架</Tag> : <Tag color="green">在售</Tag> },
                    ]} />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
