import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminMembershipPlan, AdminRechargePackage, AdminResourceOption, PagedResult } from '../api/types';

type PackageForm = {
  name: string;
  description: string;
  badge: string;
  payAmountCny: number;
  bonusStars: number;
  bonusResourceIds: number[];
  bonusMembershipPlanId?: number;
  bonusMembershipDays: number;
  sortOrder: number;
  isActive: boolean;
};

const emptyForm: PackageForm = {
  name: '',
  description: '',
  badge: '',
  payAmountCny: 10,
  bonusStars: 0,
  bonusResourceIds: [],
  bonusMembershipPlanId: undefined,
  bonusMembershipDays: 0,
  sortOrder: 0,
  isActive: true,
};

export function RechargePackagesPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminRechargePackage | null>(null);
  const [creating, setCreating] = useState(false);
  const [form] = Form.useForm<PackageForm>();
  const membershipPlanId = Form.useWatch('bonusMembershipPlanId', form);

  const packagesQuery = useQuery({
    queryKey: ['admin-recharge-packages'],
    queryFn: () => apiRequest<AdminRechargePackage[]>('/admin/recharge-packages'),
  });
  const resourcesQuery = useQuery({
    queryKey: ['admin-resource-options', 'recharge'],
    queryFn: () => apiRequest<AdminResourceOption[]>('/admin/resources/options'),
  });
  const plansQuery = useQuery({
    queryKey: ['admin-membership-plans', 'recharge-options'],
    queryFn: () => apiRequest<PagedResult<AdminMembershipPlan>>('/admin/membership-plans?page=1&pageSize=100'),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-recharge-packages'] });
  const save = useMutation({
    mutationFn: async (values: PackageForm & { id?: number }) => {
      const body = {
        name: values.name,
        description: values.description,
        badge: values.badge,
        payAmountCny: values.payAmountCny,
        bonusStars: values.bonusStars,
        bonusResourceIds: (values.bonusResourceIds ?? []).join(','),
        bonusMembershipPlanId: values.bonusMembershipPlanId ?? null,
        bonusMembershipDays: values.bonusMembershipDays ?? 0,
        sortOrder: values.sortOrder ?? 0,
        isActive: values.isActive,
      };
      return apiRequest(values.id ? `/admin/recharge-packages/${values.id}` : '/admin/recharge-packages', {
        method: values.id ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      });
    },
    onSuccess: async () => {
      message.success(editing ? '充值套餐已更新' : '充值套餐已创建');
      close();
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => apiRequest(`/admin/recharge-packages/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      message.success('充值套餐已删除');
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  function close() {
    setEditing(null);
    setCreating(false);
    form.resetFields();
  }

  function open(item?: AdminRechargePackage) {
    if (item) {
      setEditing(item);
      setCreating(false);
      form.setFieldsValue({
        name: item.name,
        description: item.description ?? '',
        badge: item.badge ?? '',
        payAmountCny: item.payAmountCny,
        bonusStars: item.bonusStars,
        bonusResourceIds: item.bonusResourceIds ?? [],
        bonusMembershipPlanId: item.bonusMembershipPlanId ?? undefined,
        bonusMembershipDays: item.bonusMembershipDays,
        sortOrder: item.sortOrder,
        isActive: item.isActive,
      });
    } else {
      setEditing(null);
      setCreating(true);
      form.setFieldsValue(emptyForm);
    }
  }

  const resourceNames = new Map((resourcesQuery.data ?? []).map((resource) => [resource.id, resource.title]));
  const planNames = new Map((plansQuery.data?.items ?? []).map((plan) => [plan.id, plan.name]));

  const columns: ColumnsType<AdminRechargePackage> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '套餐', render: (_, item) => <div><Typography.Text strong>{item.name}</Typography.Text>{item.badge ? <Tag color="gold" style={{ marginLeft: 8 }}>{item.badge}</Tag> : null}<div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.description || '—'}</Typography.Text></div></div> },
    { title: '支付金额', dataIndex: 'payAmountCny', width: 120, align: 'right', render: (value: number) => `¥${Number(value).toFixed(2)}` },
    { title: '到账星币', width: 150, align: 'right', render: (_, item) => <span>{Number(item.totalStars).toFixed(2)}{item.bonusStars > 0 ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>（含赠 {Number(item.bonusStars).toFixed(2)}）</Typography.Text> : null}</span> },
    { title: '赠送内容', width: 280, render: (_, item) => <div style={{ display: 'grid', gap: 2 }}>{(item.bonusResourceIds ?? []).length > 0 ? <Typography.Text style={{ fontSize: 12 }}>资源：{(item.bonusResourceIds ?? []).map((id) => resourceNames.get(id) ?? `#${id}`).join('、')}</Typography.Text> : null}{item.bonusMembershipPlanId ? <Typography.Text style={{ fontSize: 12 }}>会员：{planNames.get(item.bonusMembershipPlanId) ?? `#${item.bonusMembershipPlanId}`}{item.bonusMembershipDays > 0 ? `（${item.bonusMembershipDays} 天）` : ''}</Typography.Text> : null}{!item.bonusStars && !(item.bonusResourceIds ?? []).length && !item.bonusMembershipPlanId ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>无额外赠送</Typography.Text> : null}</div> },
    { title: '排序', dataIndex: 'sortOrder', width: 80, align: 'right' },
    { title: '状态', dataIndex: 'isActive', width: 90, render: (value: boolean) => value ? <Tag color="green">启用</Tag> : <Tag>停用</Tag> },
    { title: '操作', width: 150, render: (_, item) => <Space size={4}><Button size="small" onClick={() => open(item)}>编辑</Button><Popconfirm title="确认删除该充值套餐？" onConfirm={() => remove.mutate(item.id)}><Button size="small" danger loading={remove.isPending}>删除</Button></Popconfirm></Space> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>充值套餐</h1><p>配置星币充值套餐；支付金额与基础星币按 1 CNY = 1 星币，额外赠送星币、资源或会员。</p></div><Button type="primary" onClick={() => open()}>新建套餐</Button></div>
      <Alert type="info" showIcon style={{ marginBottom: 16 }} message="仅当至少一个外部支付通道启用时，前台才开放充值；否则显示充值通道维护中。" />
      {packagesQuery.error ? <Alert type="error" showIcon message={packagesQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <Table<AdminRechargePackage> rowKey="id" loading={packagesQuery.isLoading} columns={columns} dataSource={packagesQuery.data ?? []} pagination={false} scroll={{ x: 1280 }} />
      </Card>

      <Modal open={Boolean(editing) || creating} title={editing ? `编辑充值套餐 #${editing.id}` : '新建充值套餐'} okText={editing ? '保存' : '创建'} cancelText="取消" confirmLoading={save.isPending} onCancel={() => { if (!save.isPending) close(); }} onOk={() => form.submit()} width={760}>
        <Form<PackageForm> form={form} layout="vertical" onFinish={(values) => save.mutate({ ...values, id: editing?.id })}>
          <Space.Compact block>
            <Form.Item name="name" label="套餐名称" rules={[{ required: true }]} style={{ flex: 1 }}><Input placeholder="例如：100 元套餐" /></Form.Item>
            <Form.Item name="badge" label="角标" style={{ flex: 1, marginLeft: 12 }}><Input placeholder="例如：热销" /></Form.Item>
            <Form.Item name="sortOrder" label="排序" style={{ width: 120, marginLeft: 12 }}><InputNumber style={{ width: '100%' }} /></Form.Item>
          </Space.Compact>
          <Form.Item name="description" label="套餐说明"><Input.TextArea rows={2} maxLength={500} showCount /></Form.Item>
          <Space.Compact block>
            <Form.Item name="payAmountCny" label="支付金额（元）" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber min={0.01} precision={2} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="bonusStars" label="额外赠送星币" style={{ flex: 1, marginLeft: 12 }}><InputNumber min={0} precision={2} style={{ width: '100%' }} /></Form.Item>
          </Space.Compact>
          <Form.Item name="bonusResourceIds" label="额外赠送资源"><Select mode="multiple" allowClear optionFilterProp="label" options={(resourcesQuery.data ?? []).map((resource) => ({ value: resource.id, label: resource.title }))} placeholder="可选，多选" /></Form.Item>
          <Space.Compact block>
            <Form.Item name="bonusMembershipPlanId" label="额外赠送会员" style={{ flex: 1 }}><Select allowClear options={(plansQuery.data?.items ?? []).map((plan) => ({ value: plan.id, label: `${plan.name}${plan.isLifetime ? '（终身）' : ''}` }))} placeholder="可选" /></Form.Item>
            <Form.Item name="bonusMembershipDays" label="赠送天数（0 = 套餐默认）" style={{ flex: 1, marginLeft: 12 }}><InputNumber min={0} precision={0} style={{ width: '100%' }} disabled={!membershipPlanId} /></Form.Item>
          </Space.Compact>
          <Form.Item name="isActive" label="启用" valuePropName="checked"><Switch /></Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
