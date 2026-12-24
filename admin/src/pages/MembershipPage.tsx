import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminMembershipPlan, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type PlanForm = {
  name: string;
  slug: string;
  durationDays: number;
  price: number;
  discountRate: number;
  description: string;
  isLifetime: boolean;
  badge: string;
};

const emptyPlan: PlanForm = {
  name: '', slug: '', durationDays: 30, price: 0, discountRate: 0, description: '', isLifetime: false, badge: '',
};

export function MembershipPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminMembershipPlan | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<PlanForm>();
  const watchedLifetime = Form.useWatch('isLifetime', form);
  const watchedDuration = Form.useWatch('durationDays', form);
  const maxDiscountRate = watchedLifetime ? 0.4 : (watchedDuration ?? 30) <= 7 ? 0.15 : (watchedDuration ?? 30) <= 31 ? 0.25 : 0.4;

  const plansQuery = useQuery({
    queryKey: ['admin-membership-plans', page, pageSize, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PagedResult<AdminMembershipPlan>>(`/admin/membership-plans?${params.toString()}`);
    },
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-membership-plans'] });

  const create = useMutation({
    mutationFn: async (input: PlanForm) => apiRequest('/admin/membership-plans', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success('会员套餐已创建'); closeModal(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const update = useMutation({
    mutationFn: async (input: PlanForm & { id: number }) =>
      apiRequest(`/admin/membership-plans/${input.id}`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success('会员套餐已更新'); closeModal(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/membership-plans/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('会员套餐已删除'); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });

  function closeModal() {
    setEditing(null);
    setIsCreating(false);
    form.resetFields();
  }

  function openCreator() {
    setEditing(null);
    setIsCreating(true);
    form.setFieldsValue(emptyPlan);
  }

  function openEditor(plan: AdminMembershipPlan) {
    setIsCreating(false);
    setEditing(plan);
    form.setFieldsValue({
      name: plan.name,
      slug: plan.slug,
      durationDays: plan.durationDays,
      price: plan.price,
      discountRate: plan.discountRate,
      description: plan.description ?? '',
      isLifetime: Boolean(plan.isLifetime),
      badge: plan.badge ?? '',
    });
  }

  const columns: ColumnsType<AdminMembershipPlan> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '名称', dataIndex: 'name', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: 'URL 标识', dataIndex: 'slug', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '时长', dataIndex: 'durationDays', width: 100, render: (value: number, plan) => plan.isLifetime ? '永久' : `${value} 天` },
    { title: '价格', dataIndex: 'price', width: 100, align: 'right', render: (value: number) => Number(value).toFixed(2) },
    { title: '折扣力度', dataIndex: 'discountRate', width: 110, align: 'right', render: (value: number) => Number(value) > 0 ? `最高减免 ${(Number(value) * 100).toFixed(0)}%` : '无折扣' },
    { title: '订阅数', dataIndex: 'activeSubscribers', width: 90, align: 'right', render: (value?: number) => value ?? 0 },
    { title: '角标', dataIndex: 'badge', width: 100, render: (value?: string) => value ? <Tag>{value}</Tag> : '—' },
    {
      title: '操作', width: 150,
      render: (_, plan) => (
        <Space size={4}>
          <Button size="small" onClick={() => openEditor(plan)}>编辑</Button>
          <Popconfirm title="确认删除该会员套餐？" onConfirm={() => remove.mutate(plan.id)}>
            <Button size="small" danger loading={remove.isPending}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>会员套餐</h1><p>折扣力度按减免比例填写：体验档最高 15%、包月档最高 25%、终身档最高 40%；0 表示不打折。已有订阅或订单的套餐不可删除。</p></div>
        <Button type="primary" onClick={openCreator}>新建套餐</Button>
      </div>
      {plansQuery.error ? <Alert type="error" showIcon message={plansQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索套餐名称或 URL 标识" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 260 }} />
            <Typography.Text type="secondary">共 {plansQuery.data?.total ?? 0} 个</Typography.Text>
          </Space>
        </div>
        <Table<AdminMembershipPlan>
          rowKey="id"
          loading={plansQuery.isLoading}
          columns={columns}
          dataSource={plansQuery.data?.items ?? []}
          pagination={false}
        />
        <ServerPager page={page} pageSize={pageSize} total={plansQuery.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal
        open={Boolean(editing) || isCreating}
        title={isCreating ? '新建会员套餐' : `编辑会员套餐 #${editing?.id ?? ''}`}
        okText={isCreating ? '创建' : '保存'}
        cancelText="取消"
        confirmLoading={create.isPending || update.isPending}
        onCancel={() => { if (!create.isPending && !update.isPending) closeModal(); }}
        onOk={() => form.submit()}
      >
        <Form<PlanForm> form={form} layout="vertical" onFinish={(values) => {
          if (editing) update.mutate({ ...values, id: editing.id });
          else if (isCreating) create.mutate(values);
        }}>
          <Space.Compact block>
            <Form.Item name="name" label="名称" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item>
            <Form.Item name="slug" label="URL 标识" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item>
          </Space.Compact>
          <Form.Item name="description" label="描述"><Input.TextArea rows={3} /></Form.Item>
          <Space.Compact block>
            <Form.Item name="durationDays" label="时长（天）" rules={[{ required: true }]} style={{ flex: 1 }}>
              <InputNumber min={1} style={{ width: '100%' }} disabled={Form.useWatch('isLifetime', form)} />
            </Form.Item>
            <Form.Item name="price" label="价格" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}>
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="discountRate"
              label="折扣力度（减免比例）"
              rules={[{ required: true }]}
              extra={`当前档位最高 ${(maxDiscountRate * 100).toFixed(0)}%，0 表示不打折`}
              style={{ flex: 1, marginLeft: 12 }}
            >
              <InputNumber min={0} max={maxDiscountRate} step={0.01} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <Space.Compact block>
            <Form.Item name="badge" label="角标" style={{ flex: 1 }}><Input /></Form.Item>
            <Form.Item name="isLifetime" label="永久会员" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item>
          </Space.Compact>
        </Form>
      </Modal>
    </section>
  );
}
