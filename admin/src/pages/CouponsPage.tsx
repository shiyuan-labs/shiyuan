import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminCategory, AdminCoupon, AdminCouponUsagesResponse, AdminResourceOption, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type CouponForm = {
  name: string;
  code: string;
  discountType: 'FixedAmount' | 'Percentage';
  discountValue: number;
  minimumOrderAmount: number;
  applicableOrderType?: 'Resource' | 'Membership';
  scopeMode: 'all' | 'category' | 'resources';
  applicableCategoryId?: number;
  applicableResourceIds?: number[];
  startsAt?: string;
  expiresAt?: string;
  totalQuantity: number;
  perUserLimit: number;
  isActive: boolean;
};

const emptyCoupon: CouponForm = {
  name: '', code: '', discountType: 'FixedAmount', discountValue: 0, minimumOrderAmount: 0,
  scopeMode: 'all', totalQuantity: 0, perUserLimit: 0, isActive: true,
};

export function CouponsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminCoupon | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<boolean | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [usageCoupon, setUsageCoupon] = useState<AdminCoupon | null>(null);
  const [usagePage, setUsagePage] = useState(1);
  const [form] = Form.useForm<CouponForm>();
  const scopeMode = Form.useWatch('scopeMode', form);

  const couponsQuery = useQuery({
    queryKey: ['admin-coupons', page, pageSize, search, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== undefined) params.set('isActive', String(statusFilter));
      return apiRequest<PagedResult<AdminCoupon>>(`/admin/coupons?${params.toString()}`);
    },
  });
  const resourcesQuery = useQuery({
    queryKey: ['admin-resources'],
    queryFn: () => apiRequest<AdminResourceOption[]>('/admin/resources/options'),
  });
  const categoriesQuery = useQuery({
    queryKey: ['admin-categories-options'],
    queryFn: () => apiRequest<PagedResult<AdminCategory>>('/admin/categories?page=1&pageSize=100'),
  });

  const usagesQuery = useQuery({
    queryKey: ['admin-coupon-usages', usageCoupon?.id, usagePage],
    enabled: Boolean(usageCoupon),
    queryFn: () => apiRequest<AdminCouponUsagesResponse>(`/admin/coupons/${usageCoupon!.id}/usages?page=${usagePage}&pageSize=20`),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-coupons'] });

  const payload = (input: CouponForm) => ({
    name: input.name,
    code: input.code,
    discountType: input.discountType,
    discountValue: input.discountValue,
    minimumOrderAmount: input.minimumOrderAmount,
    applicableOrderType: input.applicableOrderType,
    applicableCategoryId: input.scopeMode === 'category' ? input.applicableCategoryId : null,
    applicableResourceIds: input.scopeMode === 'resources' ? input.applicableResourceIds ?? [] : [],
    applicableResourceId: null,
    startsAt: input.startsAt ? new Date(input.startsAt).toISOString() : null,
    expiresAt: input.expiresAt ? new Date(input.expiresAt).toISOString() : null,
    totalQuantity: input.totalQuantity,
    perUserLimit: input.perUserLimit,
    isActive: input.isActive,
  });

  const create = useMutation({
    mutationFn: async (input: CouponForm) => apiRequest('/admin/coupons', { method: 'POST', body: JSON.stringify(payload(input)) }),
    onSuccess: async () => { message.success('优惠券已创建'); closeModal(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const update = useMutation({
    mutationFn: async (input: CouponForm & { id: number }) =>
      apiRequest(`/admin/coupons/${input.id}`, { method: 'PUT', body: JSON.stringify(payload(input)) }),
    onSuccess: async () => { message.success('优惠券已更新'); closeModal(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/coupons/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('优惠券已删除'); await invalidate(); },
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
    form.setFieldsValue(emptyCoupon);
  }

  function openEditor(coupon: AdminCoupon) {
    setIsCreating(false);
    setEditing(coupon);
    form.setFieldsValue({
      name: coupon.name,
      code: coupon.code,
      discountType: coupon.discountType === 'Percentage' ? 'Percentage' : 'FixedAmount',
      discountValue: coupon.discountValue,
      minimumOrderAmount: coupon.minimumOrderAmount,
      applicableOrderType: coupon.applicableOrderType === 'Resource' || coupon.applicableOrderType === 'Membership'
        ? coupon.applicableOrderType
        : undefined,
      scopeMode: coupon.applicableCategoryId ? 'category' : (coupon.applicableResourceIds ?? []).length > 0 ? 'resources' : 'all',
      applicableCategoryId: coupon.applicableCategoryId ?? undefined,
      applicableResourceIds: coupon.applicableResourceIds ?? [],
      startsAt: coupon.startsAt ? coupon.startsAt.slice(0, 16) : '',
      expiresAt: coupon.expiresAt ? coupon.expiresAt.slice(0, 16) : '',
      totalQuantity: coupon.totalQuantity ?? 0,
      perUserLimit: coupon.perUserLimit ?? 0,
      isActive: Boolean(coupon.isActive),
    });
  }

  const columns: ColumnsType<AdminCoupon> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '名称', dataIndex: 'name', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: '编码', dataIndex: 'code', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '类型', dataIndex: 'discountType', width: 100, render: (value: string) => value === 'Percentage' ? '百分比' : '固定金额' },
    { title: '优惠值', dataIndex: 'discountValue', width: 100, align: 'right', render: (value: number, coupon) => coupon.discountType === 'Percentage' ? `${(Number(value) * 100).toFixed(0)}%` : Number(value).toFixed(2) },
    { title: '最低金额', dataIndex: 'minimumOrderAmount', width: 100, align: 'right', render: (value: number) => Number(value).toFixed(2) },
    { title: '适用范围', width: 220, render: (_, coupon) => <Typography.Text ellipsis={{ tooltip: coupon.scopeText }} style={{ maxWidth: 210 }}>{coupon.scopeText || (coupon.applicableOrderType ? (coupon.applicableOrderType === 'Resource' ? '资源订单' : '会员订单') : '全部订单')}</Typography.Text> },
    { title: '有效期', width: 170, render: (_, coupon) => coupon.startsAt || coupon.expiresAt
      ? `${coupon.startsAt ? new Date(coupon.startsAt).toLocaleDateString('zh-CN') : '不限'} – ${coupon.expiresAt ? new Date(coupon.expiresAt).toLocaleDateString('zh-CN') : '不限'}`
      : '长期' },
    { title: '总量/已兑/已用', width: 130, align: 'right', render: (_, coupon) => `${coupon.totalQuantity || '不限'} / ${coupon.claimedCount ?? 0} / ${coupon.usedCount ?? 0}` },
    { title: '每人限用', dataIndex: 'perUserLimit', width: 90, align: 'right', render: (value?: number) => value ? value : '不限' },
    { title: '状态', dataIndex: 'isActive', width: 80, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    {
      title: '操作', width: 240,
      render: (_, coupon) => (
        <Space size={4}>
          <Button size="small" onClick={() => openEditor(coupon)}>编辑</Button>
          <Button size="small" onClick={() => { setUsageCoupon(coupon); setUsagePage(1); }}>使用明细</Button>
          <Popconfirm title="确认删除该优惠券？" onConfirm={() => remove.mutate(coupon.id)}>
            <Button size="small" danger loading={remove.isPending}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>优惠券</h1><p>优惠码留空会自动生成 dis-xxxx-xxxx-xxxx；用户需在个人中心券包兑换后使用。变更会写审计日志。</p></div>
        <Button type="primary" onClick={openCreator}>新建优惠券</Button>
      </div>
      {couponsQuery.error ? <Alert type="error" showIcon message={couponsQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索名称或编码" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 240 }} />
            <Select allowClear placeholder="全部状态" style={{ width: 120 }} value={statusFilter} onChange={(value) => { setStatusFilter(value); setPage(1); }} options={[{ value: true, label: '启用' }, { value: false, label: '停用' }]} />
            <Typography.Text type="secondary">共 {couponsQuery.data?.total ?? 0} 张</Typography.Text>
          </Space>
        </div>
        <Table<AdminCoupon>
          rowKey="id"
          loading={couponsQuery.isLoading}
          columns={columns}
          dataSource={couponsQuery.data?.items ?? []}
          pagination={false}
        />
        <ServerPager page={page} pageSize={pageSize} total={couponsQuery.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal
        open={Boolean(editing) || isCreating}
        title={isCreating ? '新建优惠券' : `编辑优惠券 #${editing?.id ?? ''}`}
        okText={isCreating ? '创建' : '保存'}
        cancelText="取消"
        confirmLoading={create.isPending || update.isPending}
        onCancel={() => { if (!create.isPending && !update.isPending) closeModal(); }}
        onOk={() => form.submit()}
      >
        <Form<CouponForm> form={form} layout="vertical" onFinish={(values) => {
          if (editing) update.mutate({ ...values, id: editing.id });
          else if (isCreating) create.mutate(values);
        }}>
          <Space.Compact block>
            <Form.Item name="name" label="名称" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item>
            <Form.Item
              name="code"
              label="优惠码（可选）"
              extra="留空自动生成 dis-xxxx-xxxx-xxxx；手动填写时检查重复。"
              style={{ flex: 1, marginLeft: 12 }}
            >
              <Input placeholder="留空自动生成" />
            </Form.Item>
          </Space.Compact>
          <Space.Compact block>
            <Form.Item name="discountType" label="优惠类型" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Select options={[{ value: 'FixedAmount', label: '固定金额' }, { value: 'Percentage', label: '百分比' }]} />
            </Form.Item>
            <Form.Item name="discountValue" label="优惠值" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}>
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="minimumOrderAmount" label="最低金额" style={{ flex: 1, marginLeft: 12 }}>
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <Space.Compact block>
            <Form.Item name="applicableOrderType" label="适用订单" style={{ flex: 1 }}>
              <Select allowClear placeholder="全部订单" options={[{ value: 'Resource', label: '资源' }, { value: 'Membership', label: '会员' }]} />
            </Form.Item>
            <Form.Item name="scopeMode" label="适用范围" style={{ flex: 1, marginLeft: 12 }}>
              <Select options={[
                { value: 'all', label: '全部资源' },
                { value: 'category', label: '指定分类' },
                { value: 'resources', label: '指定资源（可多选）' },
              ]} />
            </Form.Item>
          </Space.Compact>
          {scopeMode === 'category' ? (
            <Form.Item name="applicableCategoryId" label="适用分类" rules={[{ required: true, message: '请选择分类' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="选择手游资源、端游资源等整个分类"
                options={(categoriesQuery.data?.items ?? []).map((category) => ({ value: category.id, label: `${category.name} (#${category.id})` }))}
              />
            </Form.Item>
          ) : null}
          {scopeMode === 'resources' ? (
            <Form.Item name="applicableResourceIds" label="适用资源（可多选）" rules={[{ required: true, message: '请选择至少一个资源' }]}>
              <Select
                mode="multiple"
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder="选择可使用该优惠券的资源"
                options={(resourcesQuery.data ?? []).map((resource) => ({ value: resource.id, label: `${resource.title} (#${resource.id})` }))}
              />
            </Form.Item>
          ) : null}
          <Space.Compact block>
            <Form.Item name="startsAt" label="开始时间" style={{ flex: 1 }}><Input type="datetime-local" /></Form.Item>
            <Form.Item name="expiresAt" label="结束时间" style={{ flex: 1, marginLeft: 12 }}><Input type="datetime-local" /></Form.Item>
          </Space.Compact>
          <Space.Compact block>
            <Form.Item name="totalQuantity" label="发放总量（0 不限）" style={{ flex: 1 }}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="perUserLimit" label="每人限用（0 不限）" style={{ flex: 1, marginLeft: 12 }}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="isActive" label="启用" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item>
          </Space.Compact>
        </Form>
      </Modal>

      <Modal
        open={Boolean(usageCoupon)}
        title={`优惠券使用明细${usageCoupon ? ` · ${usageCoupon.name}` : ''}`}
        footer={null}
        width={1000}
        onCancel={() => setUsageCoupon(null)}
      >
        {usagesQuery.data ? (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Space wrap>
              <Tag color="blue">已用 {usagesQuery.data.usedCount} 张</Tag>
              <Tag color="gold">优惠合计 {Number(usagesQuery.data.usedAmount).toFixed(2)}</Tag>
              <Tag>{usagesQuery.data.remaining === null || usagesQuery.data.remaining === undefined ? '总量不限' : `剩余 ${usagesQuery.data.remaining} 张`}</Tag>
            </Space>
            <Table
              rowKey="id"
              loading={usagesQuery.isLoading}
              dataSource={usagesQuery.data.items}
              pagination={false}
              size="small"
              columns={[
                { title: '订单号', dataIndex: 'orderNo', width: 200 },
                { title: '用户', width: 170, render: (_: unknown, item) => <div><div>{item.userName}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.userEmail}</Typography.Text></div> },
                { title: '状态', dataIndex: 'status', width: 90, render: (value: string) => <Tag color={value === 'Paid' ? 'green' : value === 'Cancelled' ? 'red' : 'gold'}>{value}</Tag> },
                { title: '原价', dataIndex: 'originalAmount', width: 90, align: 'right', render: (value: number) => Number(value).toFixed(2) },
                { title: '优惠券优惠', dataIndex: 'couponDiscountAmount', width: 110, align: 'right', render: (value: number) => Number(value).toFixed(2) },
                { title: '实付', dataIndex: 'payableAmount', width: 90, align: 'right', render: (value: number) => Number(value).toFixed(2) },
                { title: '时间', dataIndex: 'createdAt', width: 170, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
              ]}
            />
            <ServerPager page={usagePage} pageSize={20} total={usagesQuery.data.total} onChange={setUsagePage} onPageSizeChange={() => undefined} />
          </Space>
        ) : null}
      </Modal>
    </section>
  );
}
