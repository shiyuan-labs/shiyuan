import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminMembershipPlan, AdminMembershipSubscription, AdminUser, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type GrantForm = { userId: number; planId: number; days?: number; note: string };
type ExtendForm = { days: number; note: string };
type CancelForm = { note: string };

const statusLabels: Record<string, string> = { active: '生效中', scheduled: '待生效', expired: '已过期', cancelled: '已取消' };
const statusColors: Record<string, string> = { active: 'green', scheduled: 'blue', expired: 'default', cancelled: 'red' };

export function MembershipSubscriptionsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [grantOpen, setGrantOpen] = useState(false);
  const [extending, setExtending] = useState<AdminMembershipSubscription | null>(null);
  const [cancelling, setCancelling] = useState<AdminMembershipSubscription | null>(null);
  const [grantForm] = Form.useForm<GrantForm>();
  const [extendForm] = Form.useForm<ExtendForm>();
  const [cancelForm] = Form.useForm<CancelForm>();

  const query = useQuery({
    queryKey: ['admin-membership-subscriptions', page, pageSize, search, status],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      return apiRequest<PagedResult<AdminMembershipSubscription>>(`/admin/membership-subscriptions?${params.toString()}`);
    },
  });
  const usersQuery = useQuery({
    queryKey: ['admin-users', 'membership-options'],
    queryFn: () => apiRequest<PagedResult<AdminUser>>('/admin/users?page=1&pageSize=100'),
  });
  const plansQuery = useQuery({
    queryKey: ['admin-membership-plans', 'options'],
    queryFn: () => apiRequest<PagedResult<AdminMembershipPlan>>('/admin/membership-plans?page=1&pageSize=100'),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-membership-subscriptions'] });
  const grant = useMutation({
    mutationFn: async (input: GrantForm) => apiRequest(`/admin/users/${input.userId}/membership-grant`, {
      method: 'POST',
      body: JSON.stringify({ planId: input.planId, days: input.days ?? null, note: input.note }),
    }),
    onSuccess: async () => { message.success('会员已赠送'); setGrantOpen(false); grantForm.resetFields(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const extend = useMutation({
    mutationFn: async (input: ExtendForm & { id: number }) => apiRequest(`/admin/membership-subscriptions/${input.id}/extend`, {
      method: 'POST',
      body: JSON.stringify({ days: input.days, note: input.note }),
    }),
    onSuccess: async () => { message.success('会员有效期已延长'); setExtending(null); extendForm.resetFields(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const cancel = useMutation({
    mutationFn: async (input: CancelForm & { id: number }) => apiRequest(`/admin/membership-subscriptions/${input.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ note: input.note }),
    }),
    onSuccess: async () => { message.success('会员已取消'); setCancelling(null); cancelForm.resetFields(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });

  const columns: ColumnsType<AdminMembershipSubscription> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '用户', width: 200, render: (_, item) => <div><div>{item.userName || '—'}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.userEmail}</Typography.Text></div> },
    { title: '套餐', dataIndex: 'planName', width: 150 },
    { title: '状态', dataIndex: 'status', width: 100, render: (value: string) => <Tag color={statusColors[value]}>{statusLabels[value] ?? value}</Tag> },
    { title: '开始时间', dataIndex: 'startsAt', width: 170, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
    { title: '到期时间', dataIndex: 'expiresAt', width: 170, render: (value?: string | null, item?: AdminMembershipSubscription) => item?.planIsLifetime ? '终身' : value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    { title: '创建时间', dataIndex: 'createdAt', width: 170, render: (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    {
      title: '操作',
      width: 170,
      render: (_, item) => (
        <Space size={4}>
          <Button size="small" disabled={item.planIsLifetime || item.status === 'cancelled'} onClick={() => { setExtending(item); extendForm.setFieldsValue({ days: 30, note: '' }); }}>延长</Button>
          <Popconfirm title="确认取消该会员订阅？" onConfirm={() => { setCancelling(item); cancelForm.setFieldsValue({ note: '' }); }} disabled={item.status === 'cancelled'}>
            <Button size="small" danger disabled={item.status === 'cancelled'}>取消</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>会员订阅</h1><p>查询用户会员状态，赠送、延长或取消订阅；所有操作写审计日志。</p></div>
        <Button type="primary" onClick={() => { setGrantOpen(true); grantForm.setFieldsValue({ userId: undefined as unknown as number, planId: undefined as unknown as number, days: undefined, note: '' }); }}>赠送会员</Button>
      </div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索用户、邮箱或套餐" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 280 }} />
            <Select allowClear placeholder="全部状态" style={{ width: 140 }} value={status} onChange={(value) => { setStatus(value); setPage(1); }} options={Object.entries(statusLabels).map(([value, label]) => ({ value, label }))} />
            <Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text>
          </Space>
        </div>
        <Table<AdminMembershipSubscription> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1150 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal open={grantOpen} title="赠送会员" okText="确认赠送" cancelText="取消" confirmLoading={grant.isPending} onCancel={() => { if (!grant.isPending) { setGrantOpen(false); grantForm.resetFields(); } }} onOk={() => grantForm.submit()}>
        <Form<GrantForm> form={grantForm} layout="vertical" onFinish={(values) => grant.mutate(values)}>
          <Form.Item name="userId" label="用户" rules={[{ required: true, message: '请选择用户' }]}><Select showSearch optionFilterProp="label" options={(usersQuery.data?.items ?? []).map((user) => ({ value: user.id, label: `${user.name}（${user.email}）` }))} /></Form.Item>
          <Form.Item name="planId" label="会员套餐" rules={[{ required: true, message: '请选择套餐' }]}><Select options={(plansQuery.data?.items ?? []).map((plan) => ({ value: plan.id, label: `${plan.name}（${plan.isLifetime ? '终身' : `${plan.durationDays} 天`}）` }))} /></Form.Item>
          <Form.Item name="days" label="赠送天数（留空使用套餐天数）"><InputNumber min={1} max={3650} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="note" label="备注"><Input.TextArea rows={2} maxLength={200} showCount /></Form.Item>
        </Form>
      </Modal>

      <Modal open={Boolean(extending)} title={`延长会员 #${extending?.id ?? ''}`} okText="确认延长" cancelText="取消" confirmLoading={extend.isPending} onCancel={() => { if (!extend.isPending) { setExtending(null); extendForm.resetFields(); } }} onOk={() => extendForm.submit()}>
        <Typography.Paragraph>用户：{extending?.userName}（{extending?.userEmail}），套餐：{extending?.planName}</Typography.Paragraph>
        <Form<ExtendForm> form={extendForm} layout="vertical" onFinish={(values) => { if (extending) extend.mutate({ ...values, id: extending.id }); }}>
          <Form.Item name="days" label="延长天数" rules={[{ required: true }]}><InputNumber min={1} max={3650} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="note" label="备注"><Input.TextArea rows={2} maxLength={200} showCount /></Form.Item>
        </Form>
      </Modal>

      <Modal open={Boolean(cancelling)} title={`取消会员 #${cancelling?.id ?? ''}`} okText="确认取消" cancelText="取消" confirmLoading={cancel.isPending} onCancel={() => { if (!cancel.isPending) { setCancelling(null); cancelForm.resetFields(); } }} onOk={() => cancelForm.submit()}>
        <Typography.Paragraph>用户：{cancelling?.userName}（{cancelling?.userEmail}），套餐：{cancelling?.planName}</Typography.Paragraph>
        <Form<CancelForm> form={cancelForm} layout="vertical" onFinish={(values) => { if (cancelling) cancel.mutate({ ...values, id: cancelling.id }); }}>
          <Form.Item name="note" label="取消原因"><Input.TextArea rows={2} maxLength={200} showCount /></Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
