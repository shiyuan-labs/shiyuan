import { Alert, App, Avatar, Button, Card, Descriptions, Form, Grid, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminDepartment, AdminOrganization, AdminRole, AdminUser, PagedResult } from '../api/types';
import { AdminUserSessionsDrawer } from '../components/AdminUserSessionsDrawer';
import { MediaLightbox } from '../components/MediaLightbox';
import { ServerPager } from '../components/ServerPager';

type UserForm = {
  name: string;
  role: 'User' | 'Admin';
  adminRoleId?: number;
  organizationId?: number;
  departmentId?: number;
  isDisabled: boolean;
};

type AdjustmentForm = {
  amount: number;
  reason: string;
};

type RechargeRefundForm = {
  amount: number;
  reason: string;
  referenceNo?: string;
};

type PasswordForm = {
  newPassword: string;
  confirmPassword: string;
};

const PASSWORD_PUNCTUATION = '!@#$%^&*()-_=+[]{};:,.?/|~';

function validateAdminPassword(value?: string): string | null {
  const password = value ?? '';
  if (password.length < 8) return '密码至少 8 位';
  if (password.length > 128) return '密码不能超过 128 位';
  if (!/[A-Za-z]/.test(password)) return '密码必须包含英文字母';
  if (!/[0-9]/.test(password)) return '密码必须包含数字';
  if (![...password].some((character) => PASSWORD_PUNCTUATION.includes(character))) return '密码必须包含常用标点符号';
  return null;
}

export function UsersPage() {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'disabled' | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [detailUser, setDetailUser] = useState<AdminUser | null>(null);
  const [adjusting, setAdjusting] = useState<AdminUser | null>(null);
  const [refundingRecharge, setRefundingRecharge] = useState<AdminUser | null>(null);
  const [securityUser, setSecurityUser] = useState<AdminUser | null>(null);
  const [sessionsUser, setSessionsUser] = useState<AdminUser | null>(null);
  const [previewAvatar, setPreviewAvatar] = useState<{ url: string; title: string } | null>(null);
  const [userForm] = Form.useForm<UserForm>();
  const [adjustmentForm] = Form.useForm<AdjustmentForm>();
  const [rechargeRefundForm] = Form.useForm<RechargeRefundForm>();
  const [passwordForm] = Form.useForm<PasswordForm>();
  const role = Form.useWatch('role', userForm);
  const organizationId = Form.useWatch('organizationId', userForm);

  const usersQuery = useQuery({
    queryKey: ['admin-users', page, pageSize, keyword, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (keyword.trim()) params.set('search', keyword.trim());
      if (statusFilter) params.set('isDisabled', String(statusFilter === 'disabled'));
      return apiRequest<PagedResult<AdminUser>>(`/admin/users?${params.toString()}`);
    },
  });
  const rolesQuery = useQuery({
    queryKey: ['admin-roles'],
    queryFn: () => apiRequest<AdminRole[]>('/admin/admin-roles'),
  });
  const organizationsQuery = useQuery({
    queryKey: ['admin-organizations'],
    queryFn: () => apiRequest<AdminOrganization[]>('/admin/organizations'),
  });
  const departmentsQuery = useQuery({
    queryKey: ['admin-departments'],
    queryFn: () => apiRequest<AdminDepartment[]>('/admin/departments'),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };

  const update = useMutation({
    mutationFn: async (input: UserForm & { id: number }) =>
      apiRequest(`/admin/users/${input.id}`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: async () => {
      message.success('用户已更新');
      setEditing(null);
      userForm.resetFields();
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const adjustBalance = useMutation({
    mutationFn: async (input: AdjustmentForm & { id: number }) =>
      apiRequest(`/admin/users/${input.id}/wallet-adjustment`, {
        method: 'POST',
        body: JSON.stringify({
          amount: input.amount,
          reason: input.reason,
          requestId: window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
        }),
      }),
    onSuccess: async () => {
      message.success('余额已调整，钱包流水已生成');
      setAdjusting(null);
      adjustmentForm.resetFields();
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const refundRecharge = useMutation({
    mutationFn: async (input: RechargeRefundForm & { id: number }) =>
      apiRequest(`/admin/users/${input.id}/recharge-refund`, {
        method: 'POST',
        body: JSON.stringify({
          amount: input.amount,
          reason: input.reason,
          referenceNo: input.referenceNo,
          requestId: window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
        }),
      }),
    onSuccess: async () => {
      message.success('充值星币退款已完成，余额已扣减');
      setRefundingRecharge(null);
      rechargeRefundForm.resetFields();
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const securityAction = useMutation({
    mutationFn: async (input: { id: number; action: 'force-logout' | 'unlock' | 'reset-two-factor' | 'send-password-reset' }) =>
      apiRequest(`/admin/users/${input.id}/${input.action}`, { method: 'POST' }),
    onSuccess: async (_, input) => {
      const labels = {
        'force-logout': '已强制下线，用户需要重新登录',
        unlock: '账号锁定已解除',
        'reset-two-factor': '二次验证已重置',
        'send-password-reset': '密码重置验证码已发送',
      };
      message.success(labels[input.action]);
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const resetPassword = useMutation({
    mutationFn: async (input: { id: number; newPassword: string }) =>
      apiRequest(`/admin/users/${input.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: input.newPassword }),
      }),
    onSuccess: async () => {
      message.success('密码已更新，该账号需要使用新密码重新登录');
      passwordForm.resetFields();
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const departments = (departmentsQuery.data ?? []).filter(
    (department) => !organizationId || department.organizationId === organizationId,
  );

  function openEditor(user: AdminUser) {
    if (user.isDeleted) {
      message.warning('已注销账号不能编辑');
      return;
    }
    setEditing(user);
    userForm.setFieldsValue({
      name: user.name,
      role: user.role === 'Admin' ? 'Admin' : 'User',
      adminRoleId: user.adminRoleId ?? undefined,
      organizationId: user.organizationId ?? undefined,
      departmentId: user.departmentId ?? undefined,
      isDisabled: Boolean(user.disabledAt),
    });
  }

  function openAdjustment(user: AdminUser) {
    if (user.isDeleted || user.disabledAt) {
      message.warning('已注销或禁用账号不能调整余额');
      return;
    }
    setAdjusting(user);
    adjustmentForm.setFieldsValue({ amount: 0, reason: '' });
  }

  const columns: ColumnsType<AdminUser> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '头像', width: 64, render: (_, user) => <button type="button" className="admin-avatar-button" disabled={!user.avatarUrl} onClick={() => user.avatarUrl && setPreviewAvatar({ url: user.avatarUrl, title: `${user.name} 的头像` })} aria-label={`查看 ${user.name} 的头像`}><Avatar size={36} src={user.avatarUrl}>{user.name?.slice(0, 1)}</Avatar></button> },
    { title: '昵称', dataIndex: 'name', width: 150 },
    { title: '邮箱', dataIndex: 'email', ellipsis: true },
    {
      title: '状态',
      dataIndex: 'disabledAt',
      width: 100,
      render: (_value, user) => user.isDeleted
        ? <Tag color="default">已注销</Tag>
        : user.banned ? <Tag color="red">已封禁</Tag>
          : user.disabledAt ? <Tag color="red">已禁用</Tag> : <Tag color="green">正常</Tag>,
    },
    { title: '角色', dataIndex: 'role', width: 90, render: (value: string) => <Tag color={value === 'Admin' ? 'red' : 'default'}>{value}</Tag> },
    { title: '岗位/组织', width: 180, render: (_, user) => user.isDeleted ? '—' : <span>{user.adminRoleName || '—'}{user.organizationName ? ` / ${user.organizationName}` : ''}{user.departmentName ? ` / ${user.departmentName}` : ''}</span> },
    { title: '余额', dataIndex: 'walletBalance', width: 190, align: 'right', render: (value: number, user) => <div><div>星币 {Number(value).toFixed(2)}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>签到币 {Number(user.checkInCoinBalance ?? 0).toFixed(2)}</Typography.Text></div> },
    { title: '会员', width: 100, render: (_, user) => user.membership?.isActive ? <Tag color="gold">{user.membership.planName || '会员'}</Tag> : '—' },
    { title: '已付订单', dataIndex: 'paidOrderCount', width: 90, align: 'right', render: (value?: number) => value ?? 0 },
    { title: '违规', dataIndex: 'violationCount', width: 70, align: 'right', render: (value?: number) => value ?? 0 },
    {
      title: '操作',
      width: 340,
      fixed: 'right',
      render: (_, user) => (
        <Space size={4}>
          <Button size="small" onClick={() => setDetailUser(user)}>详情</Button>
          <Button size="small" onClick={() => openEditor(user)} disabled={Boolean(user.isDeleted)}>编辑</Button>
          <Button size="small" onClick={() => openAdjustment(user)} disabled={Boolean(user.isDeleted || user.disabledAt)}>调余额</Button>
          <Button size="small" danger onClick={() => { setRefundingRecharge(user); rechargeRefundForm.resetFields(); }} disabled={Boolean(user.isDeleted || user.disabledAt || Number(user.walletBalance) <= 0)}>退充值</Button>
          <Button size="small" onClick={() => setSessionsUser(user)} disabled={Boolean(user.isDeleted)}>登录设备</Button>
          <Button size="small" onClick={() => { setSecurityUser(user); passwordForm.resetFields(); }} disabled={Boolean(user.isDeleted)}>安全</Button>
        </Space>
      ),
    },
  ];

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>用户管理</h1><p>编辑角色/组织与禁用状态；余额调整会写钱包流水和审计日志。</p></div>
      </div>
      {usersQuery.error ? <Alert type="error" showIcon message={usersQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space>
            <Input.Search
              allowClear
              placeholder="搜索昵称或邮箱"
              value={keyword}
              onChange={(event) => { setKeyword(event.target.value); setPage(1); }}
              style={{ width: 260 }}
            />
            <Select allowClear placeholder="全部状态" style={{ width: 130 }} value={statusFilter} onChange={(value) => { setStatusFilter(value); setPage(1); }} options={[{ value: 'active', label: '正常' }, { value: 'disabled', label: '已禁用/注销' }]} />
            <Typography.Text type="secondary">共 {usersQuery.data?.total ?? 0} 人</Typography.Text>
          </Space>
        </div>
        {isMobile ? (
          <div className="admin-user-cards" aria-label="用户列表">
            {(usersQuery.data?.items ?? []).map((user) => (
              <Card key={user.id} size="small" className="admin-user-card" loading={usersQuery.isLoading}>
                <div className="admin-user-card__head">
                  <div className="admin-user-card__identity">
                    <button type="button" className="admin-avatar-button" disabled={!user.avatarUrl} onClick={() => user.avatarUrl && setPreviewAvatar({ url: user.avatarUrl, title: `${user.name} 的头像` })} aria-label={`查看 ${user.name} 的头像`}>
                      <Avatar size={38} src={user.avatarUrl}>{user.name?.slice(0, 1)}</Avatar>
                    </button>
                    <div>
                      <strong>{user.name}</strong>
                      <div className="admin-user-card__email">{user.email}</div>
                    </div>
                  </div>
                  <Space size={4} wrap>
                    {user.isDeleted ? <Tag>已注销</Tag> : user.banned ? <Tag color="red">已封禁</Tag> : user.disabledAt ? <Tag color="red">已禁用</Tag> : <Tag color="green">正常</Tag>}
                    <Tag color={user.role === 'Admin' ? 'red' : 'default'}>{user.role}</Tag>
                  </Space>
                </div>
                <div className="admin-user-card__meta">
                  <span>星币 {Number(user.walletBalance).toFixed(2)}</span>
                  <span>签到币 {Number(user.checkInCoinBalance ?? 0).toFixed(2)}</span>
                  <span>违规 {user.violationCount ?? 0}</span>
                  <span>订单 {user.paidOrderCount ?? 0}</span>
                </div>
                <Space wrap>
                  <Button size="small" onClick={() => setDetailUser(user)}>详情</Button>
                  <Button size="small" onClick={() => openEditor(user)} disabled={Boolean(user.isDeleted)}>编辑</Button>
                  <Button size="small" onClick={() => openAdjustment(user)} disabled={Boolean(user.isDeleted || user.disabledAt)}>调余额</Button>
                  <Button size="small" danger onClick={() => { setRefundingRecharge(user); rechargeRefundForm.resetFields(); }} disabled={Boolean(user.isDeleted || user.disabledAt || Number(user.walletBalance) <= 0)}>退充值</Button>
                  <Button size="small" onClick={() => setSessionsUser(user)} disabled={Boolean(user.isDeleted)}>登录设备</Button>
                  <Button size="small" type="primary" ghost onClick={() => { setSecurityUser(user); passwordForm.resetFields(); }} disabled={Boolean(user.isDeleted)}>安全 / 改密码</Button>
                </Space>
              </Card>
            ))}
            {!usersQuery.isLoading && (usersQuery.data?.items.length ?? 0) === 0 ? <Typography.Text type="secondary">没有匹配的用户</Typography.Text> : null}
          </div>
        ) : (
          <Table<AdminUser>
            rowKey="id"
            loading={usersQuery.isLoading}
            columns={columns}
            dataSource={usersQuery.data?.items ?? []}
            pagination={false}
            scroll={{ x: 1240 }}
          />
        )}
        <ServerPager page={page} pageSize={pageSize} total={usersQuery.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal
        open={Boolean(editing)}
        title={`编辑用户 #${editing?.id ?? ''}`}
        okText="保存"
        cancelText="取消"
        confirmLoading={update.isPending}
        onCancel={() => { if (!update.isPending) { setEditing(null); userForm.resetFields(); } }}
        onOk={() => userForm.submit()}
      >
        <Form<UserForm> form={userForm} layout="vertical" onFinish={(values) => {
          if (editing) update.mutate({ ...values, id: editing.id });
        }}>
          <Form.Item name="name" label="昵称" rules={[{ required: true }]}><Input /></Form.Item>
          <Space.Compact block>
            <Form.Item name="role" label="角色" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Select options={[{ value: 'User', label: '普通用户' }, { value: 'Admin', label: '管理员' }]} />
            </Form.Item>
            <Form.Item name="adminRoleId" label="管理员岗位" style={{ flex: 1, marginLeft: 12 }}>
              <Select allowClear disabled={role !== 'Admin'} options={(rolesQuery.data ?? []).map((item) => ({ value: item.id, label: item.name }))} />
            </Form.Item>
          </Space.Compact>
          <Space.Compact block>
            <Form.Item name="organizationId" label="组织" style={{ flex: 1 }}>
              <Select allowClear options={(organizationsQuery.data ?? []).map((item) => ({ value: item.id, label: item.name }))} />
            </Form.Item>
            <Form.Item name="departmentId" label="部门" style={{ flex: 1, marginLeft: 12 }}>
              <Select allowClear options={departments.map((item) => ({ value: item.id, label: item.name }))} />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="isDisabled" label="禁用账号" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Typography.Text type="secondary">余额请使用“调余额”操作，禁止直接改余额以保证钱包流水一致。</Typography.Text>
        </Form>
      </Modal>

      <Modal
        open={Boolean(securityUser)}
        title={`账号安全 #${securityUser?.id ?? ''}`}
        footer={null}
        onCancel={() => { setSecurityUser(null); passwordForm.resetFields(); }}
      >
        <p style={{ color: '#6c6c66', lineHeight: 1.7 }}>
          {securityUser?.name}（{securityUser?.email}）。以下操作均会写审计日志。
        </p>
        <Typography.Title level={5} style={{ marginTop: 0 }}>修改登录密码</Typography.Title>
        <Form<PasswordForm>
          form={passwordForm}
          layout="vertical"
          onFinish={(values) => {
            if (!securityUser) return;
            if (values.newPassword !== values.confirmPassword) {
              message.error('两次输入的密码不一致');
              return;
            }
            resetPassword.mutate({ id: securityUser.id, newPassword: values.newPassword });
          }}
        >
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[
              { required: true, message: '请输入新密码' },
              { validator: (_, value) => {
                const error = validateAdminPassword(value);
                return error ? Promise.reject(new Error(error)) : Promise.resolve();
              } },
            ]}
          >
            <Input.Password autoComplete="new-password" placeholder="8–128 位，含字母、数字和标点" />
          </Form.Item>
          <Form.Item name="confirmPassword" label="确认新密码" rules={[{ required: true, message: '请再次输入新密码' }]}>
            <Input.Password autoComplete="new-password" placeholder="再次输入新密码" />
          </Form.Item>
          <Button block type="primary" htmlType="submit" loading={resetPassword.isPending}>更新密码</Button>
        </Form>
        <Typography.Title level={5} style={{ marginTop: 20 }}>其他安全操作</Typography.Title>
        <Space direction="vertical" style={{ width: '100%' }}>
          <Button block onClick={() => securityUser && setSessionsUser(securityUser)}>管理登录设备</Button>
          <Popconfirm title="强制该用户下线？现有登录令牌将立即失效。" onConfirm={() => securityUser && securityAction.mutate({ id: securityUser.id, action: 'force-logout' })}>
            <Button block loading={securityAction.isPending}>强制下线</Button>
          </Popconfirm>
          <Popconfirm title="解除该账号的登录锁定？" onConfirm={() => securityUser && securityAction.mutate({ id: securityUser.id, action: 'unlock' })}>
            <Button block loading={securityAction.isPending}>解除登录锁定</Button>
          </Popconfirm>
          <Popconfirm title="重置该账号的邮箱二次验证？用户下次登录将不再要求二次验证码。" onConfirm={() => securityUser && securityAction.mutate({ id: securityUser.id, action: 'reset-two-factor' })}>
            <Button block danger loading={securityAction.isPending}>重置二次验证</Button>
          </Popconfirm>
          <Popconfirm title="向该用户邮箱发送密码重置验证码？" onConfirm={() => securityUser && securityAction.mutate({ id: securityUser.id, action: 'send-password-reset' })}>
            <Button block loading={securityAction.isPending}>发送密码重置验证码</Button>
          </Popconfirm>
        </Space>
      </Modal>

      <Modal
        open={Boolean(detailUser)}
        title={`用户详情${detailUser ? ` · ${detailUser.name} (#${detailUser.id})` : ''}`}
        width={900}
        footer={<Button onClick={() => setDetailUser(null)}>关闭</Button>}
        onCancel={() => setDetailUser(null)}
      >
        {detailUser ? (
          <div style={{ display: 'grid', gap: 16 }}>
            <Descriptions title="账号信息" bordered size="small" column={2} items={[
              { key: 'id', label: '用户 ID', children: detailUser.id },
              { key: 'email', label: '邮箱', children: <Typography.Text copyable>{detailUser.email}</Typography.Text> },
              { key: 'name', label: '昵称', children: detailUser.name },
              { key: 'role', label: '角色', children: <Tag color={detailUser.role === 'Admin' ? 'red' : 'default'}>{detailUser.role}</Tag> },
              { key: 'adminRole', label: '管理员岗位', children: detailUser.adminRoleName || '—' },
              { key: 'org', label: '组织/部门', children: [detailUser.organizationName, detailUser.departmentName].filter(Boolean).join(' / ') || '—' },
              { key: 'status', label: '账号状态', children: detailUser.isDeleted ? <Tag>已注销</Tag> : detailUser.banned ? <Tag color="red">已封禁</Tag> : detailUser.disabledAt ? <Tag color="red">已禁用</Tag> : <Tag color="green">正常</Tag> },
              { key: 'wallet', label: '星币余额', children: `星币 ${Number(detailUser.walletBalance ?? 0).toFixed(2)} / 签到币 ${Number(detailUser.checkInCoinBalance ?? 0).toFixed(2)}` },
              { key: 'membership', label: '会员', children: detailUser.membership?.isActive ? `${detailUser.membership.planName || '会员'}${detailUser.membership.expiresAt ? ` · 到期 ${new Date(detailUser.membership.expiresAt).toLocaleString('zh-CN', { hour12: false })}` : ' · 长期'}` : '—' },
              { key: 'orders', label: '已付订单', children: detailUser.paidOrderCount ?? 0 },
              { key: 'violations', label: '违规次数', children: detailUser.violationCount ?? 0 },
              { key: 'banReason', label: '封禁原因', children: detailUser.banReason || '—' },
            ]} />

            <Descriptions title="注册信息" bordered size="small" column={2} items={[
              { key: 'registeredAt', label: '注册时间', children: new Date(detailUser.createdAt).toLocaleString('zh-CN', { hour12: false }) },
              { key: 'terms', label: '协议同意时间', children: detailUser.termsAcceptedAt ? new Date(detailUser.termsAcceptedAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
              { key: 'regIp', label: '注册 IP', children: detailUser.registrationIp ? <Typography.Text copyable>{detailUser.registrationIp}</Typography.Text> : '未记录（历史账号）' },
              { key: 'regCountry', label: '注册 IP 所属国家/地区', children: detailUser.registrationCountry || '未记录' },
              { key: 'regDevice', label: '注册设备', children: detailUser.registrationDevice || '未记录' },
              { key: 'regUa', label: '注册 User-Agent', children: detailUser.registrationUserAgent ? <Typography.Text type="secondary" style={{ wordBreak: 'break-all' }}>{detailUser.registrationUserAgent}</Typography.Text> : '未记录' },
            ]} />

            <Descriptions title="最近登录" bordered size="small" column={2} items={[
              { key: 'loginAt', label: '最近登录时间', children: detailUser.lastLoginAt ? new Date(detailUser.lastLoginAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
              { key: 'loginIp', label: '登录 IP', children: detailUser.lastLoginIp ? <Typography.Text copyable>{detailUser.lastLoginIp}</Typography.Text> : '—' },
              { key: 'loginCountry', label: '登录 IP 所属国家/地区', children: detailUser.lastLoginCountry || '未记录' },
              { key: 'loginDevice', label: '登录设备', children: detailUser.lastLoginDevice || '未记录' },
              { key: 'loginUa', label: '登录 User-Agent', span: 2, children: detailUser.lastLoginUserAgent ? <Typography.Text type="secondary" style={{ wordBreak: 'break-all' }}>{detailUser.lastLoginUserAgent}</Typography.Text> : '未记录' },
            ]} />

            <Descriptions title="安全状态" bordered size="small" column={2} items={[
              { key: 'twoFactor', label: '邮箱二次验证', children: detailUser.twoFactorEnabled ? <Tag color="green">已开启</Tag> : <Tag>未开启</Tag> },
              { key: 'failed', label: '连续登录失败', children: `${detailUser.failedLoginAttempts ?? 0} 次` },
              { key: 'lastFailedAt', label: '最近失败时间', children: detailUser.lastFailedLoginAt ? new Date(detailUser.lastFailedLoginAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
              { key: 'lastFailedIp', label: '最近失败 IP', children: detailUser.lastFailedLoginIp || '—' },
              { key: 'locked', label: '锁定至', children: detailUser.lockedUntil ? new Date(detailUser.lockedUntil).toLocaleString('zh-CN', { hour12: false }) : '未锁定' },
              { key: 'disabled', label: '禁用时间', children: detailUser.disabledAt ? new Date(detailUser.disabledAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
            ]} />
          </div>
        ) : null}
      </Modal>

      <AdminUserSessionsDrawer user={sessionsUser} onClose={() => setSessionsUser(null)} />

      <MediaLightbox
        media={previewAvatar ? { url: previewAvatar.url, type: 'Image', title: previewAvatar.title } : null}
        onClose={() => setPreviewAvatar(null)}
      />

      <Modal
        open={Boolean(adjusting)}
        title={`调整余额 #${adjusting?.id ?? ''}`}
        okText="确认调整"
        cancelText="取消"
        confirmLoading={adjustBalance.isPending}
        onCancel={() => { if (!adjustBalance.isPending) { setAdjusting(null); adjustmentForm.resetFields(); } }}
        onOk={() => adjustmentForm.submit()}
      >
        <p style={{ color: '#6c6c66', lineHeight: 1.7 }}>
          {adjusting?.name} 当前星币 {Number(adjusting?.walletBalance ?? 0).toFixed(2)}，签到币 {Number(adjusting?.checkInCoinBalance ?? 0).toFixed(2)}。
          正数增加，负数扣减；此操作只调整星币，不影响签到币。
        </p>
        <Form<AdjustmentForm> form={adjustmentForm} layout="vertical" onFinish={(values) => {
          if (adjusting) adjustBalance.mutate({ ...values, id: adjusting.id });
        }}>
          <Form.Item name="amount" label="调整金额" rules={[{ required: true }]}>
            <InputNumber precision={2} style={{ width: '100%' }} placeholder="例如 100 或 -50" />
          </Form.Item>
          <Form.Item name="reason" label="调整原因" rules={[{ required: true, min: 2, message: '请填写至少 2 个字的原因' }]}>
            <Input.TextArea rows={3} maxLength={200} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(refundingRecharge)}
        title={`充值星币退款${refundingRecharge ? ` · ${refundingRecharge.name} (#${refundingRecharge.id})` : ''}`}
        okText="确认退款"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        confirmLoading={refundRecharge.isPending}
        onCancel={() => { if (!refundRecharge.isPending) { setRefundingRecharge(null); rechargeRefundForm.resetFields(); } }}
        onOk={() => rechargeRefundForm.submit()}
      >
        {refundingRecharge ? (
          <>
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="仅退还星币，不会扣减签到币"
              description={`当前星币余额 ${Number(refundingRecharge.walletBalance ?? 0).toFixed(2)}，签到币 ${Number(refundingRecharge.checkInCoinBalance ?? 0).toFixed(2)}。退款金额不能超过星币余额。`}
            />
            <Form<RechargeRefundForm> form={rechargeRefundForm} layout="vertical" onFinish={(values) => {
              refundRecharge.mutate({ ...values, id: refundingRecharge.id });
            }}>
              <Form.Item name="amount" label="退款金额（星币）" rules={[{ required: true, message: '请输入退款金额' }]}>
                <InputNumber min={0.01} max={Number(refundingRecharge.walletBalance ?? 0)} precision={2} style={{ width: '100%' }} placeholder={`最多 ${Number(refundingRecharge.walletBalance ?? 0).toFixed(2)}`} />
              </Form.Item>
              <Form.Item name="referenceNo" label="渠道退款单号（可选）">
                <Input maxLength={100} placeholder="易支付或其他渠道退款单号" />
              </Form.Item>
              <Form.Item name="reason" label="退款原因" rules={[{ required: true, min: 2, message: '请填写至少 2 个字的原因' }]}>
                <Input.TextArea rows={3} maxLength={200} showCount />
              </Form.Item>
            </Form>
          </>
        ) : null}
      </Modal>
    </section>
  );
}
