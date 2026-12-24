import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tabs, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminDepartment, AdminOrganization, AdminUser, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type OrgForm = { name: string; code: string; description: string; sortOrder: number; isActive: boolean };
type DeptForm = { organizationId: number; name: string; code: string; description: string; sortOrder: number; isActive: boolean; leaderUserId?: number };

const emptyOrg: OrgForm = { name: '', code: '', description: '', sortOrder: 0, isActive: true };
const emptyDept: DeptForm = { organizationId: 0, name: '', code: '', description: '', sortOrder: 0, isActive: true };

export function OrganizationsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [orgEditing, setOrgEditing] = useState<AdminOrganization | null>(null);
  const [orgCreating, setOrgCreating] = useState(false);
  const [orgSearch, setOrgSearch] = useState('');
  const [orgPage, setOrgPage] = useState(1);
  const [orgPageSize, setOrgPageSize] = useState(20);
  const [deptEditing, setDeptEditing] = useState<AdminDepartment | null>(null);
  const [deptCreating, setDeptCreating] = useState(false);
  const [deptSearch, setDeptSearch] = useState('');
  const [deptOrgFilter, setDeptOrgFilter] = useState<number | undefined>();
  const [deptPage, setDeptPage] = useState(1);
  const [deptPageSize, setDeptPageSize] = useState(20);
  const [orgForm] = Form.useForm<OrgForm>();
  const [deptForm] = Form.useForm<DeptForm>();

  const orgQuery = useQuery({
    queryKey: ['admin-organizations', orgPage, orgPageSize, orgSearch],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(orgPage), pageSize: String(orgPageSize) });
      if (orgSearch.trim()) params.set('search', orgSearch.trim());
      return apiRequest<PagedResult<AdminOrganization>>(`/admin/organizations?${params.toString()}`);
    },
  });
  const deptQuery = useQuery({
    queryKey: ['admin-departments', deptPage, deptPageSize, deptSearch, deptOrgFilter],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(deptPage), pageSize: String(deptPageSize) });
      if (deptSearch.trim()) params.set('search', deptSearch.trim());
      if (deptOrgFilter) params.set('organizationId', String(deptOrgFilter));
      return apiRequest<PagedResult<AdminDepartment>>(`/admin/departments?${params.toString()}`);
    },
  });
  const orgOptionsQuery = useQuery({
    queryKey: ['admin-organizations', 'options'],
    queryFn: () => apiRequest<PagedResult<AdminOrganization>>('/admin/organizations?page=1&pageSize=100'),
  });
  const userOptionsQuery = useQuery({
    queryKey: ['admin-users', 'options'],
    queryFn: () => apiRequest<PagedResult<AdminUser>>('/admin/users?page=1&pageSize=100'),
  });

  const invalidateOrgs = () => queryClient.invalidateQueries({ queryKey: ['admin-organizations'] });
  const invalidateDepts = () => queryClient.invalidateQueries({ queryKey: ['admin-departments'] });
  const saveOrg = useMutation({
    mutationFn: async (input: OrgForm & { id?: number }) => apiRequest(input.id ? `/admin/organizations/${input.id}` : '/admin/organizations', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success(orgEditing ? '组织已更新' : '组织已创建'); closeOrg(); await invalidateOrgs(); },
    onError: (error: Error) => message.error(error.message),
  });
  const removeOrg = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/organizations/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('组织已删除'); await Promise.all([invalidateOrgs(), invalidateDepts()]); },
    onError: (error: Error) => message.error(error.message),
  });
  const saveDept = useMutation({
    mutationFn: async (input: DeptForm & { id?: number }) => apiRequest(input.id ? `/admin/departments/${input.id}` : '/admin/departments', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success(deptEditing ? '部门已更新' : '部门已创建'); closeDept(); await Promise.all([invalidateDepts(), invalidateOrgs()]); },
    onError: (error: Error) => message.error(error.message),
  });
  const removeDept = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/departments/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('部门已删除'); await Promise.all([invalidateDepts(), invalidateOrgs()]); },
    onError: (error: Error) => message.error(error.message),
  });

  function closeOrg() { setOrgEditing(null); setOrgCreating(false); orgForm.resetFields(); }
  function openOrg(item?: AdminOrganization) {
    if (item) { setOrgEditing(item); setOrgCreating(false); orgForm.setFieldsValue({ name: item.name, code: item.code, description: item.description ?? '', sortOrder: item.sortOrder, isActive: item.isActive !== false }); }
    else { setOrgEditing(null); setOrgCreating(true); orgForm.setFieldsValue(emptyOrg); }
  }
  function closeDept() { setDeptEditing(null); setDeptCreating(false); deptForm.resetFields(); }
  function openDept(item?: AdminDepartment) {
    if (item) { setDeptEditing(item); setDeptCreating(false); deptForm.setFieldsValue({ organizationId: item.organizationId, name: item.name, code: item.code, description: item.description ?? '', sortOrder: item.sortOrder, isActive: item.isActive !== false, leaderUserId: item.leaderUserId ?? undefined }); }
    else { setDeptEditing(null); setDeptCreating(true); deptForm.setFieldsValue({ ...emptyDept, organizationId: deptOrgFilter ?? orgOptionsQuery.data?.items[0]?.id ?? 0 }); }
  }

  const orgColumns: ColumnsType<AdminOrganization> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '组织名称', dataIndex: 'name', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: '编码', dataIndex: 'code', width: 160, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '部门数', dataIndex: 'departments', width: 90, align: 'right', render: (value?: AdminDepartment[]) => value?.length ?? 0 },
    { title: '成员数', dataIndex: 'memberCount', width: 90, align: 'right', render: (value?: number) => value ?? 0 },
    { title: '排序', dataIndex: 'sortOrder', width: 80, align: 'right' },
    { title: '状态', dataIndex: 'isActive', width: 90, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    { title: '操作', width: 150, render: (_, item) => <Space size={4}><Button size="small" onClick={() => openOrg(item)}>编辑</Button><Popconfirm title="确认删除该组织？" onConfirm={() => removeOrg.mutate(item.id)}><Button size="small" danger loading={removeOrg.isPending}>删除</Button></Popconfirm></Space> },
  ];
  const deptColumns: ColumnsType<AdminDepartment> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '所属组织', dataIndex: 'organizationName', width: 150, render: (value?: string) => value || '—' },
    { title: '部门名称', dataIndex: 'name', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: '编码', dataIndex: 'code', width: 150, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '负责人', dataIndex: 'leaderUserName', width: 120, render: (value?: string | null) => value || '—' },
    { title: '成员数', dataIndex: 'memberCount', width: 90, align: 'right', render: (value?: number) => value ?? 0 },
    { title: '状态', dataIndex: 'isActive', width: 90, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    { title: '操作', width: 150, render: (_, item) => <Space size={4}><Button size="small" onClick={() => openDept(item)}>编辑</Button><Popconfirm title="确认删除该部门？" onConfirm={() => removeDept.mutate(item.id)}><Button size="small" danger loading={removeDept.isPending}>删除</Button></Popconfirm></Space> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>组织与部门</h1><p>维护组织结构、部门负责人和成员归属；用户详情页可绑定组织/部门。</p></div></div>
      <Tabs
        items={[
          {
            key: 'organizations',
            label: '组织',
            children: (
              <Card className="admin-table-card">
                <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索名称、编码或描述" value={orgSearch} onChange={(event) => { setOrgSearch(event.target.value); setOrgPage(1); }} style={{ width: 260 }} /><Button type="primary" onClick={() => openOrg()}>新建组织</Button><Typography.Text type="secondary">共 {orgQuery.data?.total ?? 0} 条</Typography.Text></Space></div>
                {orgQuery.error ? <Alert type="error" showIcon message={orgQuery.error.message} style={{ marginBottom: 16 }} /> : null}
                <Table<AdminOrganization> rowKey="id" loading={orgQuery.isLoading} columns={orgColumns} dataSource={orgQuery.data?.items ?? []} pagination={false} scroll={{ x: 950 }} />
                <ServerPager page={orgPage} pageSize={orgPageSize} total={orgQuery.data?.total ?? 0} onChange={setOrgPage} onPageSizeChange={(size) => { setOrgPageSize(size); setOrgPage(1); }} />
              </Card>
            ),
          },
          {
            key: 'departments',
            label: '部门',
            children: (
              <Card className="admin-table-card">
                <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索部门名称、编码或描述" value={deptSearch} onChange={(event) => { setDeptSearch(event.target.value); setDeptPage(1); }} style={{ width: 260 }} /><Select allowClear placeholder="全部组织" style={{ width: 180 }} value={deptOrgFilter} onChange={(value) => { setDeptOrgFilter(value); setDeptPage(1); }} options={(orgOptionsQuery.data?.items ?? []).map((org) => ({ value: org.id, label: org.name }))} /><Button type="primary" onClick={() => openDept()}>新建部门</Button><Typography.Text type="secondary">共 {deptQuery.data?.total ?? 0} 条</Typography.Text></Space></div>
                {deptQuery.error ? <Alert type="error" showIcon message={deptQuery.error.message} style={{ marginBottom: 16 }} /> : null}
                <Table<AdminDepartment> rowKey="id" loading={deptQuery.isLoading} columns={deptColumns} dataSource={deptQuery.data?.items ?? []} pagination={false} scroll={{ x: 1000 }} />
                <ServerPager page={deptPage} pageSize={deptPageSize} total={deptQuery.data?.total ?? 0} onChange={setDeptPage} onPageSizeChange={(size) => { setDeptPageSize(size); setDeptPage(1); }} />
              </Card>
            ),
          },
        ]}
      />
      <Modal open={Boolean(orgEditing) || orgCreating} title={orgEditing ? `编辑组织 #${orgEditing.id}` : '新建组织'} okText={orgEditing ? '保存' : '创建'} cancelText="取消" confirmLoading={saveOrg.isPending} onCancel={() => { if (!saveOrg.isPending) closeOrg(); }} onOk={() => orgForm.submit()}>
        <Form<OrgForm> form={orgForm} layout="vertical" onFinish={(values) => saveOrg.mutate({ ...values, id: orgEditing?.id })}>
          <Space.Compact block><Form.Item name="name" label="组织名称" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="code" label="编码" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Form.Item name="description" label="描述"><Input.TextArea rows={3} /></Form.Item>
          <Space.Compact block><Form.Item name="sortOrder" label="排序" style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} /></Form.Item><Form.Item name="isActive" label="启用" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item></Space.Compact>
        </Form>
      </Modal>
      <Modal open={Boolean(deptEditing) || deptCreating} title={deptEditing ? `编辑部门 #${deptEditing.id}` : '新建部门'} okText={deptEditing ? '保存' : '创建'} cancelText="取消" confirmLoading={saveDept.isPending} onCancel={() => { if (!saveDept.isPending) closeDept(); }} onOk={() => deptForm.submit()}>
        <Form<DeptForm> form={deptForm} layout="vertical" onFinish={(values) => saveDept.mutate({ ...values, id: deptEditing?.id })}>
          <Form.Item name="organizationId" label="所属组织" rules={[{ required: true }]}><Select options={(orgOptionsQuery.data?.items ?? []).map((org) => ({ value: org.id, label: org.name }))} /></Form.Item>
          <Space.Compact block><Form.Item name="name" label="部门名称" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="code" label="编码" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Form.Item name="description" label="描述"><Input.TextArea rows={3} /></Form.Item>
          <Form.Item name="leaderUserId" label="负责人"><Select allowClear showSearch optionFilterProp="label" options={(userOptionsQuery.data?.items ?? []).map((user) => ({ value: user.id, label: `${user.name}（${user.email}）` }))} /></Form.Item>
          <Space.Compact block><Form.Item name="sortOrder" label="排序" style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} /></Form.Item><Form.Item name="isActive" label="启用" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item></Space.Compact>
        </Form>
      </Modal>
    </section>
  );
}
