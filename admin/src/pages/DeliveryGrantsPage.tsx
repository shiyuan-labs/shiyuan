import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminDeliveryGrant, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type ReissueForm = { reason: string; remainingOpenCount: number; extendDays: number; resetReissueCount: boolean };

function grantStatus(grant: AdminDeliveryGrant) {
  if (grant.status === 'available') return <Tag color="green">可用</Tag>;
  if (grant.status === 'exhausted') return <Tag color="orange">次数用尽</Tag>;
  if (grant.status === 'expired') return <Tag color="red">已过期</Tag>;
  return <Tag>已停用</Tag>;
}

export function DeliveryGrantsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<AdminDeliveryGrant | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchForm] = Form.useForm<{ reason: string }>();
  const [form] = Form.useForm<ReissueForm>();

  const isSearching = Boolean(search.trim());
  const pendingOnly = !showAll && !isSearching && !status;
  const query = useQuery({
    queryKey: ['admin-delivery-grants', page, pageSize, search, status, pendingOnly],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      if (pendingOnly) params.set('needsReissue', 'true');
      return apiRequest<PagedResult<AdminDeliveryGrant>>(`/admin/delivery-grants?${params.toString()}`);
    },
  });

  const reissue = useMutation({
    mutationFn: async (input: ReissueForm & { id: number }) => apiRequest(`/admin/delivery-grants/${input.id}/reissue`, {
      method: 'POST',
      body: JSON.stringify({
        reason: input.reason,
        remainingOpenCount: input.remainingOpenCount,
        extendDays: input.extendDays,
        resetReissueCount: input.resetReissueCount,
      }),
    }),
    onSuccess: async () => {
      message.success('查看次数已补发');
      setEditing(null);
      form.resetFields();
      await queryClient.invalidateQueries({ queryKey: ['admin-delivery-grants'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const batchReissue = useMutation({
    mutationFn: async (input: { ids: number[]; reason: string }) => apiRequest('/admin/delivery-grants/batch-reissue', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
    onSuccess: async () => {
      message.success('批量补发完成');
      setBatchOpen(false);
      setSelectedRowKeys([]);
      batchForm.resetFields();
      await queryClient.invalidateQueries({ queryKey: ['admin-delivery-grants'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  function open(grant: AdminDeliveryGrant) {
    setEditing(grant);
    form.setFieldsValue({
      reason: '',
      remainingOpenCount: grant.maxOpenCount,
      extendDays: grant.deliveryExpireDays,
      resetReissueCount: false,
    });
  }

  const columns: ColumnsType<AdminDeliveryGrant> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '用户', width: 180, render: (_, grant) => <div><div>{grant.userName}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{grant.userEmail}</Typography.Text></div> },
    { title: '资源', render: (_, grant) => <div><div>{grant.resourceTitle}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{grant.resourceSlug}</Typography.Text></div> },
    { title: '订单', dataIndex: 'orderNo', width: 200, render: (value?: string | null) => value || '—' },
    { title: '查看次数', width: 120, align: 'right', render: (_, grant) => `${grant.remainingOpenCount} / ${grant.maxOpenCount}` },
    { title: '已补发', dataIndex: 'reissueCount', width: 80, align: 'right' },
    { title: '到期时间', dataIndex: 'expiresAt', width: 170, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
    { title: '最后打开', dataIndex: 'lastOpenedAt', width: 170, render: (value?: string | null) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    { title: '状态', width: 100, render: (_, grant) => grantStatus(grant) },
    { title: '操作', width: 100, render: (_, grant) => <Button size="small" type="primary" onClick={() => open(grant)}>补发</Button> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>交付补发</h1><p>默认只显示待补发的交付凭证；搜索用户邮箱或订单号时会从全部订单中筛选。</p></div></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索用户邮箱或订单号" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 300 }} />
            <Select allowClear placeholder="全部状态" style={{ width: 140 }} value={status} onChange={(value) => { setStatus(value); setPage(1); }} options={[{ value: 'available', label: '可用' }, { value: 'exhausted', label: '次数用尽' }, { value: 'expired', label: '已过期' }, { value: 'inactive', label: '已停用' }]} />
            <Typography.Text type="secondary">共 {query.data?.total ?? 0} 条{pendingOnly ? "（待补发）" : ""}{isSearching ? "（全部订单搜索结果）" : ""}</Typography.Text>
            <Button disabled={selectedRowKeys.length === 0} onClick={() => setBatchOpen(true)}>批量补发（{selectedRowKeys.length}）</Button>
            <Button
              onClick={() => { setShowAll((current) => !current); setPage(1); setSelectedRowKeys([]); }}
              disabled={isSearching}
              title={isSearching ? '搜索会从全部订单中筛选' : undefined}
            >
              {showAll ? '只看待补发' : '显示全部'}
            </Button>
          </Space>
        </div>
        <Table<AdminDeliveryGrant>
          rowKey="id"
          loading={query.isLoading}
          columns={columns}
          dataSource={query.data?.items ?? []}
          pagination={false}
          scroll={{ x: 1350 }}
          rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
        />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal
        open={batchOpen}
        title={`批量补发 ${selectedRowKeys.length} 条交付凭证`}
        okText="确认批量补发"
        cancelText="取消"
        confirmLoading={batchReissue.isPending}
        onCancel={() => { if (!batchReissue.isPending) { setBatchOpen(false); batchForm.resetFields(); } }}
        onOk={() => batchForm.submit()}
      >
        <Typography.Paragraph type="secondary">
          将按每条凭证对应资源的交付策略重置查看次数、延长有效期、恢复启用，并增加补发次数。
        </Typography.Paragraph>
        <Form<{ reason: string }> form={batchForm} layout="vertical" onFinish={(values) => batchReissue.mutate({ ids: selectedRowKeys.map(Number), reason: values.reason })}>
          <Form.Item name="reason" label="补发原因" rules={[{ required: true, message: '请填写补发原因' }]}>
            <Input.TextArea rows={3} maxLength={200} showCount placeholder="例如：批量处理交付链接失效工单" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(editing)}
        title={editing ? `补发查看次数 #${editing.id}` : '补发查看次数'}
        okText="确认补发"
        cancelText="取消"
        confirmLoading={reissue.isPending}
        onCancel={() => { if (!reissue.isPending) { setEditing(null); form.resetFields(); } }}
        onOk={() => form.submit()}
      >
        {editing ? (
          <div style={{ marginBottom: 16 }}>
            <Typography.Paragraph>用户：{editing.userName}（{editing.userEmail}）</Typography.Paragraph>
            <Typography.Paragraph>资源：{editing.resourceTitle}</Typography.Paragraph>
            <Typography.Paragraph>当前：剩余 {editing.remainingOpenCount} / {editing.maxOpenCount} 次，补发 {editing.reissueCount} 次，到期 {new Date(editing.expiresAt).toLocaleString('zh-CN', { hour12: false })}</Typography.Paragraph>
          </div>
        ) : null}
        <Form<ReissueForm> form={form} layout="vertical" onFinish={(values) => { if (editing) reissue.mutate({ ...values, id: editing.id }); }}>
          <Form.Item name="reason" label="补发原因" htmlFor="grant-reissue-reason" rules={[{ required: true, message: '请填写补发原因' }]}><Input.TextArea id="grant-reissue-reason" rows={2} maxLength={200} showCount placeholder="例如：用户反馈交付次数用尽，客服核实后补发" /></Form.Item>
          <Space.Compact block>
            <Form.Item name="remainingOpenCount" label="查看次数" htmlFor="grant-remaining-open-count" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber id="grant-remaining-open-count" min={0} max={999} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="extendDays" label="延长天数" htmlFor="grant-extend-days" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><InputNumber id="grant-extend-days" min={1} max={3650} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="resetReissueCount" label="重置补发次数" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item>
          </Space.Compact>
        </Form>
      </Modal>
    </section>
  );
}
