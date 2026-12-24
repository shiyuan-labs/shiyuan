import { Alert, App, Button, Card, Col, Form, Input, InputNumber, Row, Space, Statistic, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiRequest } from '../api/client';
import type { LoginSecuritySettings, LoginSecurityUser } from '../api/types';

type SecurityForm = {
  requireAdminTwoFactor: boolean;
  maxFailedAttempts: number;
  lockoutMinutes: number;
  adminIpAllowlistEnabled: boolean;
  adminIpAllowlistCidrs: string;
};

export function LoginSecurityPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<SecurityForm>();

  const query = useQuery({
    queryKey: ['admin-login-security'],
    queryFn: () => apiRequest<LoginSecuritySettings>('/admin/login-security'),
  });

  useEffect(() => {
    if (!query.data) return;
    form.setFieldsValue({
      requireAdminTwoFactor: query.data.requireAdminTwoFactor,
      maxFailedAttempts: query.data.maxFailedAttempts,
      lockoutMinutes: query.data.lockoutMinutes,
      adminIpAllowlistEnabled: query.data.adminIpAllowlistEnabled,
      adminIpAllowlistCidrs: query.data.adminIpAllowlistCidrs,
    });
  }, [query.data, form]);

  const save = useMutation({
    mutationFn: async (values: SecurityForm) => apiRequest<LoginSecuritySettings>('/admin/login-security', { method: 'PUT', body: JSON.stringify(values) }),
    onSuccess: async () => { message.success('登录安全配置已保存'); await queryClient.invalidateQueries({ queryKey: ['admin-login-security'] }); },
    onError: (error: Error) => message.error(error.message),
  });

  const columns: ColumnsType<LoginSecurityUser> = [
    { title: '管理员', render: (_, user) => <div><div>{user.name}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{user.email}</Typography.Text></div> },
    { title: '二次验证', dataIndex: 'twoFactorEnabled', width: 100, render: (value?: boolean) => value ? <Tag color="green">已启用</Tag> : <Tag color="red">未启用</Tag> },
    { title: '失败次数', dataIndex: 'failedLoginAttempts', width: 100, align: 'right', render: (value: number) => value > 0 ? <Tag color="orange">{value}</Tag> : value },
    { title: '最后登录', dataIndex: 'lastLoginAt', width: 180, render: (value?: string | null) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    { title: '最后登录 IP', dataIndex: 'lastLoginIp', width: 160, render: (value?: string | null) => value || '—' },
    { title: '锁定至', dataIndex: 'lockedUntil', width: 180, render: (value?: string | null) => value ? <Tag color="red">{new Date(value).toLocaleString('zh-CN', { hour12: false })}</Tag> : '—' },
  ];

  const users = query.data?.users ?? [];
  const lockedCount = users.filter((user) => user.lockedUntil && new Date(user.lockedUntil) > new Date()).length;

  return (
    <section>
      <div className="admin-page-head"><div><h1>登录安全</h1><p>配置管理员二次验证、失败锁定策略，并查看管理员最近登录情况。</p></div><Button type="primary" loading={save.isPending} onClick={() => form.submit()}>保存配置</Button></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={8}><Card><Statistic title="管理员账号" value={users.length} /></Card></Col>
        <Col xs={24} sm={8}><Card><Statistic title="当前锁定账号" value={lockedCount} valueStyle={{ color: lockedCount > 0 ? '#cf1322' : undefined }} /></Card></Col>
        <Col xs={24} sm={8}><Card><Statistic title="无二次验证账号" value={users.filter((user) => !user.twoFactorEnabled).length} /></Card></Col>
      </Row>
      <Card className="admin-table-card" title="安全策略" style={{ marginBottom: 16 }}>
        <Form<SecurityForm> form={form} layout="vertical" onFinish={(values) => save.mutate(values)}>
          <Row gutter={16}>
            <Col xs={24} md={8}><Form.Item name="requireAdminTwoFactor" label="管理员邮箱二次验证" valuePropName="checked" extra="强制安全项，管理员登录必须输入邮箱验证码。"><Switch checkedChildren="强制" unCheckedChildren="关闭" disabled /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item name="maxFailedAttempts" label="失败阈值（1-10 次）" rules={[{ required: true }]}><InputNumber min={1} max={10} style={{ width: '100%' }} /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item name="lockoutMinutes" label="锁定时长（1-1440 分钟）" rules={[{ required: true }]}><InputNumber min={1} max={1440} style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          {query.data?.isSuperAdmin ? (
            <>
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 16 }}
                message="后台 IP 白名单默认关闭。启用后只允许列表内的 IP/CIDR 访问 /api/admin、管理员登录和 /admin/ 静态页。保存时当前 IP 必须在新列表中，避免自锁；误配置时可在服务器设置 SECURITY_ADMIN_IP_ALLOWLIST_DISABLED=true 并重启 API 紧急关闭。"
              />
              <Row gutter={16}>
                <Col xs={24} md={8}>
                  <Form.Item name="adminIpAllowlistEnabled" label="启用后台 IP 白名单" valuePropName="checked">
                    <Switch checkedChildren="启用" unCheckedChildren="关闭" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={16}>
                  <Form.Item name="adminIpAllowlistCidrs" label="允许的 IP / CIDR">
                    <Input.TextArea rows={3} placeholder={'例如：\n203.0.113.10\n198.51.100.0/24\n2001:db8::/32'} />
                  </Form.Item>
                </Col>
              </Row>
            </>
          ) : null}
          <Space><Button type="primary" loading={save.isPending} onClick={() => form.submit()}>保存配置</Button><Typography.Text type="secondary">管理员邮箱二次验证为强制项；如需调整失败锁定策略，修改阈值和时长后保存。</Typography.Text></Space>
        </Form>
      </Card>
      <Card className="admin-table-card" title="管理员账号安全状态">
        <Table<LoginSecurityUser> rowKey="id" loading={query.isLoading} columns={columns} dataSource={users} pagination={false} scroll={{ x: 900 }} />
      </Card>
    </section>
  );
}
