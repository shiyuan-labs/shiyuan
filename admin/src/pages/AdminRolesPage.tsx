import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminAdminRole, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

const permissionOptions = [
  ['admin.access', '概览'], ['users', '用户'], ['organizations', '组织与部门'], ['adminRoles', '管理员岗位'], ['loginSecurity', '登录安全'], ['emailRelays', '邮箱中继'],
  ['tickets', '工单'], ['resources', '资源'], ['categories', '分类'], ['membership', '会员套餐'], ['coupons', '优惠券'],
  ['inventory', '库存策略'], ['bundles', '组合包'], ['banners', '轮播图'],
  ['campaigns', '活动'], ['blog', '文章'], ['topics', '专题'],
  ['notices', '公告'], ['qa', '问答'], ['comments', '评论'], ['moderation', '内容审核'], ['seo', '站点/页面配置'], ['assets', '素材库'], ['payment', '支付通道'],
  ['refunds', '退款'], ['orders', '订单'], ['financeReports', '财务报表'], ['auditRisk', '审计风控'],
  ['operationsCenter', '运营中心'],
] as const;

type RoleForm = {
  name: string; code: string; description: string; sortOrder: number;
  isActive: boolean; isSuperAdmin: boolean; menuPermissions: string[];
};
const emptyForm: RoleForm = { name: '', code: '', description: '', sortOrder: 0, isActive: true, isSuperAdmin: false, menuPermissions: ['admin.access'] };

export function AdminRolesPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminAdminRole | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<RoleForm>();

  const query = useQuery({
    queryKey: ['admin-admin-roles', page, pageSize, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PagedResult<AdminAdminRole>>(`/admin/admin-roles?${params.toString()}`);
    },
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-admin-roles'] });
  const save = useMutation({
    mutationFn: async (input: RoleForm & { id?: number }) => apiRequest(input.id ? `/admin/admin-roles/${input.id}` : '/admin/admin-roles', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success(editing ? '管理员岗位已更新' : '管理员岗位已创建'); close(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/admin-roles/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('管理员岗位已删除'); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });

  function close() { setEditing(null); setCreating(false); form.resetFields(); }
  function open(item?: AdminAdminRole) {
    if (item) { setEditing(item); setCreating(false); form.setFieldsValue({ name: item.name, code: item.code, description: item.description ?? '', sortOrder: item.sortOrder, isActive: item.isActive !== false, isSuperAdmin: Boolean(item.isSuperAdmin), menuPermissions: item.menuPermissions ?? ['admin.access'] }); }
    else { setEditing(null); setCreating(true); form.setFieldsValue(emptyForm); }
  }

  const columns: ColumnsType<AdminAdminRole> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '岗位名称', dataIndex: 'name', render: (value: string, item) => <Space><Typography.Text strong>{value}</Typography.Text>{item.isSuperAdmin ? <Tag color="gold">超级管理员</Tag> : null}</Space> },
    { title: '编码', dataIndex: 'code', width: 160, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '菜单权限', dataIndex: 'menuPermissions', render: (value: string[]) => <Space wrap size={[4, 4]}>{(value ?? []).slice(0, 8).map((permission) => <Tag key={permission}>{permission}</Tag>)}{(value?.length ?? 0) > 8 ? <Tag>+{(value?.length ?? 0) - 8}</Tag> : null}</Space> },
    { title: '排序', dataIndex: 'sortOrder', width: 80, align: 'right' },
    { title: '状态', dataIndex: 'isActive', width: 90, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    { title: '操作', width: 150, render: (_, item) => <Space size={4}><Button size="small" onClick={() => open(item)}>编辑</Button><Popconfirm title="确认删除该管理员岗位？" onConfirm={() => remove.mutate(item.id)} disabled={item.isSuperAdmin}><Button size="small" danger disabled={item.isSuperAdmin} loading={remove.isPending}>删除</Button></Popconfirm></Space> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>管理员岗位</h1><p>配置后台菜单权限；用户详情页可将管理员账号绑定到岗位。</p></div><Button type="primary" onClick={() => open()}>新建岗位</Button></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索名称、编码或描述" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 260 }} /><Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text></Space></div>
        <Table<AdminAdminRole> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1150 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal open={Boolean(editing) || creating} title={editing ? `编辑管理员岗位 #${editing.id}` : '新建管理员岗位'} width={760} okText={editing ? '保存' : '创建'} cancelText="取消" confirmLoading={save.isPending} onCancel={() => { if (!save.isPending) close(); }} onOk={() => form.submit()}>
        <Form<RoleForm> form={form} layout="vertical" onFinish={(values) => save.mutate({ ...values, id: editing?.id })}>
          <Space.Compact block><Form.Item name="name" label="岗位名称" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="code" label="编码" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Form.Item name="description" label="描述"><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name="menuPermissions" label="菜单权限" rules={[{ required: true, message: '请至少选择一个菜单权限' }]}>
            <Select mode="multiple" optionFilterProp="label" maxTagCount="responsive" options={permissionOptions.map(([value, label]) => ({ value, label: `${label}（${value}）` }))} />
          </Form.Item>
          <Space.Compact block><Form.Item name="sortOrder" label="排序" style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} /></Form.Item><Form.Item name="isActive" label="启用" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item><Form.Item name="isSuperAdmin" label="超级管理员" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item></Space.Compact>
        </Form>
      </Modal>
    </section>
  );
}
