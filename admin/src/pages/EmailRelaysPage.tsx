import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { MailOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest, getAdminSession } from '../api/client';
import type {
  AdminEmailRelay,
  AdminEmailRelayHistory,
  AdminEmailRelayList,
  AdminEmailRelaySendLog,
  AdminEmailRelayTestResult,
  AdminEmailRelayTestTemplate,
} from '../api/types';

type RelayForm = {
  name: string;
  mode: 'Smtp' | 'MailtrapApi' | 'ResendApi';
  isEnabled: boolean;
  host: string;
  port: number;
  security: string;
  username: string;
  password: string;
  apiToken: string;
  endpoint: string;
  fromAddress: string;
  fromName: string;
  dailyLimit: number;
};

const emptyForm: RelayForm = {
  name: '',
  mode: 'Smtp',
  isEnabled: true,
  host: '',
  port: 587,
  security: 'starttls',
  username: '',
  password: '',
  apiToken: '',
  endpoint: 'https://send.api.mailtrap.io/api/send',
  fromAddress: '',
  fromName: '拾源',
  dailyLimit: 0,
};

const statusColors: Record<string, string> = {
  available: 'green',
  disabled: 'default',
  fault: 'red',
  limit: 'orange',
};

const fallbackTestTemplate: AdminEmailRelayTestTemplate = {
  subject: '【拾源】邮件中继测试',
  body: '这是一封来自「拾源」的邮件中继测试邮件。\n\n中继服务：{{provider}}\n收件邮箱：{{recipient}}\n发送时间：{{time}}\n\n如果你收到这封邮件，说明该中继服务可以正常发信。',
  placeholders: ['{{provider}}', '{{recipient}}', '{{time}}'],
};

const purposeLabels: Record<string, string> = {
  register: '注册',
  reset: '重置密码',
  login: '登录',
  admin_login: '管理员登录',
};

function formatTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('zh-CN', { hour12: false });
}

function formatLimit(value: number): string {
  return value > 0 ? `${value} 封/天` : '不限制';
}

function relayModeLabel(mode: string, host?: string): string {
  if (mode === 'MailtrapApi') return 'Mailtrap API';
  if (mode === 'ResendApi') return 'Resend API';
  return `SMTP · ${host || '未填写服务器'}`;
}

export function EmailRelaysPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<RelayForm>();
  const [editing, setEditing] = useState<AdminEmailRelay | null>(null);
  const [creating, setCreating] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailProvider, setDetailProvider] = useState<AdminEmailRelay | null>(null);
  const [detailRange, setDetailRange] = useState('7');
  const [detailPage, setDetailPage] = useState(1);
  const [testProvider, setTestProvider] = useState<AdminEmailRelay | null>(null);
  const [testRecipient, setTestRecipient] = useState('');
  const [testSubject, setTestSubject] = useState(fallbackTestTemplate.subject);
  const [testBody, setTestBody] = useState(fallbackTestTemplate.body);
  const [testError, setTestError] = useState('');
  const mode = Form.useWatch('mode', form) ?? 'Smtp';

  const testTemplateQuery = useQuery({
    queryKey: ['admin-email-relay-test-template'],
    queryFn: () => apiRequest<AdminEmailRelayTestTemplate>('/admin/email-relays/test-template'),
  });

  const query = useQuery({
    queryKey: ['admin-email-relays'],
    queryFn: () => apiRequest<AdminEmailRelayList>('/admin/email-relays'),
  });

  const historyQuery = useQuery({
    queryKey: ['admin-email-relay-history', detailProvider?.id, detailRange, detailPage],
    enabled: detailOpen && Boolean(detailProvider),
    queryFn: () => {
      if (!detailProvider) throw new Error('邮件中继服务尚未加载');
      const params = new URLSearchParams({
        range: detailRange,
        page: String(detailPage),
        pageSize: '10',
      });
      return apiRequest<AdminEmailRelayHistory>(`/admin/email-relays/${detailProvider.id}/history?${params.toString()}`);
    },
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-email-relays'] });

  const save = useMutation({
    mutationFn: async (values: RelayForm) => {
      const payload = {
        ...values,
        password: values.password ?? '',
        apiToken: values.apiToken ?? '',
      };
      return apiRequest<AdminEmailRelay>(editing ? `/admin/email-relays/${editing.id}` : '/admin/email-relays', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      message.success(editing ? '邮件中继服务已更新' : '邮件中继服务已创建');
      closeEditor();
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const remove = useMutation({
    mutationFn: (id: number) => apiRequest<{ success: boolean }>(`/admin/email-relays/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      message.success('邮件中继服务已删除，历史发送记录仍会保留');
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const sendTest = useMutation({
    mutationFn: async () => {
      if (!testProvider) throw new Error('邮件中继服务尚未选择');
      if (!testRecipient.trim()) throw new Error('请输入收件邮箱');
      return apiRequest<AdminEmailRelayTestResult>(`/admin/email-relays/${testProvider.id}/test`, {
        method: 'POST',
        body: JSON.stringify({
          recipient: testRecipient.trim(),
          subject: testSubject.trim(),
          body: testBody,
        }),
      });
    },
    onSuccess: async (result) => {
      if (result.success) {
        message.success(`${testProvider?.name ?? '中继服务'} 测试邮件已发送`);
        closeTest();
      } else {
        setTestError(result.message || '测试邮件发送失败');
      }
      await invalidate();
    },
    onError: (error: Error) => setTestError(error.message),
  });

  function closeEditor() {
    setEditing(null);
    setCreating(false);
    form.resetFields();
  }

  function openCreate() {
    setEditing(null);
    setCreating(true);
    form.setFieldsValue(emptyForm);
  }

  function openEdit(item: AdminEmailRelay) {
    setEditing(item);
    setCreating(false);
    form.setFieldsValue({
      name: item.name,
      mode: item.mode === 'MailtrapApi'
        ? 'MailtrapApi'
        : item.mode === 'ResendApi'
          ? 'ResendApi'
          : 'Smtp',
      isEnabled: item.isEnabled,
      host: item.host,
      port: item.port || 587,
      security: item.security || 'starttls',
      username: item.username,
      password: '',
      apiToken: '',
      endpoint: item.endpoint || 'https://send.api.mailtrap.io/api/send',
      fromAddress: item.fromAddress,
      fromName: item.fromName,
      dailyLimit: item.dailyLimit,
    });
  }

  function openDetail(item: AdminEmailRelay) {
    setDetailProvider(item);
    setDetailRange('7');
    setDetailPage(1);
    setDetailOpen(true);
  }

  function closeDetail() {
    setDetailOpen(false);
    setDetailProvider(null);
  }

  function openTest(item: AdminEmailRelay) {
    const template = testTemplateQuery.data ?? fallbackTestTemplate;
    setTestProvider(item);
    setTestRecipient(getAdminSession()?.user.email ?? '');
    setTestSubject(template.subject);
    setTestBody(template.body);
    setTestError('');
  }

  function closeTest() {
    setTestProvider(null);
    setTestError('');
  }

  function resetTestTemplate() {
    const template = testTemplateQuery.data ?? fallbackTestTemplate;
    setTestSubject(template.subject);
    setTestBody(template.body);
    setTestError('');
  }

  const columns: ColumnsType<AdminEmailRelay> = [
    {
      title: '服务',
      dataIndex: 'name',
      render: (value: string, item) => (
        <div>
          <Space size={6}>
            <MailOutlined />
            <Typography.Text strong>{value}</Typography.Text>
          </Space>
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {relayModeLabel(item.mode, item.host)}
            </Typography.Text>
          </div>
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 120,
      render: (value: string, item) => (
        <Space direction="vertical" size={2}>
          <Tag color={statusColors[value] ?? 'default'}>{item.statusText}</Tag>
          {item.status === 'fault' && item.disabledReason ? (
            <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis={{ tooltip: item.disabledReason }}>
              {item.disabledReason}
            </Typography.Text>
          ) : null}
        </Space>
      ),
    },
    {
      title: '今日已发送 / 上限',
      width: 190,
      render: (_, item) => (
        <div>
          <Typography.Text strong>{item.todaySent}</Typography.Text>
          <Typography.Text type="secondary"> 封</Typography.Text>
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              每日上限：{formatLimit(item.dailyLimit)}
            </Typography.Text>
          </div>
        </div>
      ),
    },
    {
      title: '最近成功',
      dataIndex: 'lastSuccessAt',
      width: 170,
      render: (value?: string | null) => formatTime(value),
    },
    {
      title: '最近失败',
      dataIndex: 'lastFailureAt',
      width: 170,
      render: (value: string | null | undefined, item: AdminEmailRelay) =>
        value ? (
          <Typography.Text type="danger" ellipsis={{ tooltip: item.lastError }}>
            {formatTime(value)}
          </Typography.Text>
        ) : (
          '—'
        ),
    },
    {
      title: '操作',
      width: 320,
      fixed: 'right',
      render: (_, item) => (
        <Space size={4} wrap>
          <Button size="small" onClick={() => openTest(item)}>测试邮件</Button>
          <Button size="small" onClick={() => openDetail(item)}>查看详情</Button>
          <Button size="small" onClick={() => openEdit(item)}>编辑</Button>
          <Popconfirm
            title="确认删除该邮件中继服务？"
            description="删除后历史发送记录仍会保留，但不再使用该服务发送邮件。"
            onConfirm={() => remove.mutate(item.id)}
          >
            <Button size="small" danger loading={remove.isPending}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const historyColumns: ColumnsType<AdminEmailRelaySendLog> = [
    {
      title: '发送时间',
      dataIndex: 'createdAt',
      width: 180,
      render: (value: string) => formatTime(value),
    },
    { title: '收件邮箱', dataIndex: 'destination', width: 240 },
    {
      title: '用途',
      dataIndex: 'purpose',
      width: 120,
      render: (value: string) => purposeLabels[value] ?? value ?? '—',
    },
    {
      title: '结果',
      dataIndex: 'success',
      width: 90,
      render: (value: boolean) => (value ? <Tag color="green">发送成功</Tag> : <Tag color="red">发送失败</Tag>),
    },
    {
      title: '耗时',
      dataIndex: 'durationMs',
      width: 90,
      align: 'right',
      render: (value: number) => `${value ?? 0} ms`,
    },
    {
      title: '错误信息',
      dataIndex: 'errorMessage',
      render: (value: string) => value ? (
        <Typography.Text type="danger" ellipsis={{ tooltip: value }} style={{ maxWidth: 260 }}>
          {value}
        </Typography.Text>
      ) : '—',
    },
  ];

  const summary = query.data?.summary;
  const history = historyQuery.data;

  return (
    <section>
      <div className="admin-page-head">
        <div>
          <h1>邮箱中继</h1>
          <p>配置 SMTP、Mailtrap API 或 Resend API 邮件中继服务，查看服务可用状态、每日发送量与发送成功率。</p>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={() => query.refetch()}>刷新</Button>
          <Button type="primary" onClick={openCreate}>新增中继服务</Button>
        </Space>
      </div>

      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}

      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}><Card><Statistic title="已配置服务" value={summary?.total ?? 0} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="当前可用" value={summary?.available ?? 0} valueStyle={{ color: '#389e0d' }} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="今日已发送" value={summary?.todaySent ?? 0} suffix="封" /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="异常 / 达上限" value={(summary?.fault ?? 0) + (summary?.limitReached ?? 0)} valueStyle={{ color: '#cf1322' }} /></Card></Col>
      </Row>

      <Card className="admin-table-card" title="邮件中继服务">
        <Table<AdminEmailRelay>
          rowKey="id"
          loading={query.isLoading}
          columns={columns}
          dataSource={query.data?.items ?? []}
          pagination={false}
          scroll={{ x: 1180 }}
        />
      </Card>

      <Modal
        open={Boolean(editing) || creating}
        title={editing ? `编辑邮件中继服务 #${editing.id}` : '新增邮件中继服务'}
        width={760}
        okText={editing ? '保存' : '创建'}
        cancelText="取消"
        confirmLoading={save.isPending}
        onCancel={() => { if (!save.isPending) closeEditor(); }}
        onOk={() => form.submit()}
      >
        <Form<RelayForm> form={form} layout="vertical" initialValues={emptyForm} onFinish={(values) => save.mutate(values)}>
          <Row gutter={16}>
            <Col xs={24} md={14}>
              <Form.Item name="name" label="服务名称" rules={[{ required: true, message: '请填写服务名称' }]}>
                <Input maxLength={80} placeholder="例如：Mailtrap、SMTP2GO" />
              </Form.Item>
            </Col>
            <Col xs={24} md={10}>
              <Form.Item name="mode" label="服务类型" rules={[{ required: true }]}>
                <Select
                  options={[
                    { value: 'Smtp', label: 'SMTP' },
                    { value: 'MailtrapApi', label: 'Mailtrap API' },
                    { value: 'ResendApi', label: 'Resend API' },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>

          {mode === 'MailtrapApi' ? (
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item name="endpoint" label="API 地址" rules={[{ required: true, message: '请填写 API 地址' }]}>
                  <Input placeholder="https://send.api.mailtrap.io/api/send" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="apiToken"
                  label="API Token"
                  extra={editing ? '留空则保持现有 Token 不变' : undefined}
                  rules={editing ? [] : [{ required: true, message: '请填写 API Token' }]}
                >
                  <Input.Password placeholder={editing?.hasApiToken ? '已配置，留空保持原值' : '请输入 API Token'} />
                </Form.Item>
              </Col>
            </Row>
          ) : mode === 'ResendApi' ? (
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="apiToken"
                  label="Resend API Token"
                  extra={editing ? '留空则保持现有 Token 不变；发件域名需先在 Resend 验证' : '发件域名需先在 Resend 后台验证'}
                  rules={editing ? [] : [{ required: true, message: '请填写 Resend API Token' }]}
                >
                  <Input.Password placeholder={editing?.hasApiToken ? '已配置，留空保持原值' : 're_...'} />
                </Form.Item>
              </Col>
            </Row>
          ) : (
            <>
              <Row gutter={16}>
                <Col xs={24} md={14}>
                  <Form.Item name="host" label="SMTP 服务器" rules={[{ required: true, message: '请填写 SMTP 服务器地址' }]}>
                    <Input placeholder="mail.example.com" />
                  </Form.Item>
                </Col>
                <Col xs={12} md={5}>
                  <Form.Item name="port" label="端口" rules={[{ required: true }]}>
                    <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={5}>
                  <Form.Item name="security" label="安全连接">
                    <Select options={[{ value: 'starttls', label: 'STARTTLS' }]} />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item name="username" label="SMTP 用户名">
                    <Input placeholder="noreply@example.com" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="password" label="SMTP 密码" extra={editing ? '留空则保持现有密码不变' : undefined}>
                    <Input.Password placeholder={editing?.hasPassword ? '已配置，留空保持原值' : '请输入 SMTP 密码'} />
                  </Form.Item>
                </Col>
              </Row>
            </>
          )}

          <Row gutter={16}>
            <Col xs={24} md={9}>
              <Form.Item
                name="fromAddress"
                label="发件邮箱"
                extra={mode === 'ResendApi' ? '需为 Resend 已验证域名下的邮箱' : undefined}
                rules={mode === 'ResendApi'
                  ? [
                      { required: true, message: '请填写 Resend 发件邮箱' },
                      { type: 'email', message: '请输入有效的发件邮箱' },
                    ]
                  : []}
              >
                <Input placeholder={mode === 'ResendApi' ? 'noreply@your-verified-domain.com' : '留空使用系统默认发件邮箱'} />
              </Form.Item>
            </Col>
            <Col xs={24} md={7}>
              <Form.Item name="fromName" label="发件人名称">
                <Input placeholder="拾源" />
              </Form.Item>
            </Col>
            <Col xs={24} md={5}>
              <Form.Item name="dailyLimit" label="每日上限" extra="0 表示不限制">
                <InputNumber min={0} max={1000000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={3}>
              <Form.Item name="isEnabled" label="启用" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      <Modal
        open={Boolean(testProvider)}
        title={testProvider ? `测试邮件 · ${testProvider.name}` : '测试邮件'}
        width={720}
        okText="发送测试邮件"
        cancelText="取消"
        confirmLoading={sendTest.isPending}
        onCancel={() => { if (!sendTest.isPending) closeTest(); }}
        onOk={() => {
          setTestError('');
          sendTest.mutate();
        }}
        destroyOnClose
      >
        <Alert
          type="info"
          showIcon
          message="测试邮件会通过当前选中的中继服务立即发送，并计入发送记录和今日发送量。"
          style={{ marginBottom: 16 }}
        />
        <Space size={8} style={{ marginBottom: 12 }} wrap>
          <Tag color={testProvider ? statusColors[testProvider.status] ?? 'default' : 'default'}>
            {testProvider?.statusText ?? '—'}
          </Tag>
          <Typography.Text type="secondary">
            {testProvider ? relayModeLabel(testProvider.mode, testProvider.host) : '—'}
          </Typography.Text>
        </Space>
        <Form layout="vertical">
          <Form.Item label="收件邮箱" required htmlFor="relay-test-recipient">
            <Input
              id="relay-test-recipient"
              value={testRecipient}
              onChange={(event) => setTestRecipient(event.target.value)}
              placeholder="输入用于接收测试邮件的邮箱"
            />
          </Form.Item>
          <Form.Item label="邮件标题" htmlFor="relay-test-subject">
            <Input
              id="relay-test-subject"
              value={testSubject}
              maxLength={200}
              onChange={(event) => setTestSubject(event.target.value)}
            />
          </Form.Item>
          <Form.Item
            label="邮件内容"
            htmlFor="relay-test-body"
            extra="可用变量：{{provider}} 服务名称、{{recipient}} 收件邮箱、{{time}} 发送时间；发送成功后会保存为默认模板"
          >
            <Input.TextArea
              id="relay-test-body"
              rows={8}
              value={testBody}
              maxLength={10000}
              onChange={(event) => setTestBody(event.target.value)}
            />
          </Form.Item>
        </Form>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <Button onClick={resetTestTemplate}>恢复默认模版</Button>
          <Typography.Text type="secondary">发送结果会同步更新服务的最近成功/失败状态。</Typography.Text>
        </div>
        {testError ? <Alert type="error" showIcon message={testError} style={{ marginTop: 12 }} /> : null}
      </Modal>

      <Modal
        open={detailOpen}
        title={detailProvider ? `${detailProvider.name} · 发送详情` : '发送详情'}
        width={980}
        footer={null}
        onCancel={closeDetail}
        destroyOnClose
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <Space wrap>
            {history?.provider ? (
              <Tag color={statusColors[history.provider.status] ?? 'default'}>{history.provider.statusText}</Tag>
            ) : null}
            <Typography.Text type="secondary">
              今日已发送 {history?.provider.todaySent ?? detailProvider?.todaySent ?? 0} 封 · 每日上限 {formatLimit(history?.provider.dailyLimit ?? detailProvider?.dailyLimit ?? 0)}
            </Typography.Text>
          </Space>
          <Segmented
            value={detailRange}
            onChange={(value) => { setDetailRange(String(value)); setDetailPage(1); }}
            options={[
              { label: '近 7 天', value: '7' },
              { label: '近 15 天', value: '15' },
              { label: '近 30 天', value: '30' },
              { label: '全部', value: 'all' },
            ]}
          />
        </div>

        {historyQuery.error ? <Alert type="error" showIcon message={historyQuery.error.message} style={{ marginBottom: 16 }} /> : null}

        <Row gutter={16} style={{ marginBottom: 16 }}>
          <Col xs={12} md={6}><Card size="small"><Statistic title="发送尝试" value={history?.totals.total ?? 0} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title="发送成功" value={history?.totals.success ?? 0} valueStyle={{ color: '#389e0d' }} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title="发送失败" value={history?.totals.failure ?? 0} valueStyle={{ color: '#cf1322' }} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title="成功率" value={history?.totals.successRate ?? 0} precision={1} suffix="%" /></Card></Col>
        </Row>

        <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
          发送记录包含成功与失败尝试，成功率按当前日期范围内的全部尝试计算。
        </Typography.Paragraph>

        <Table<AdminEmailRelaySendLog>
          rowKey="id"
          loading={historyQuery.isLoading}
          columns={historyColumns}
          dataSource={history?.items ?? []}
          scroll={{ x: 900 }}
          pagination={{
            current: history?.page ?? 1,
            pageSize: history?.pageSize ?? 10,
            total: history?.total ?? 0,
            showSizeChanger: false,
            onChange: (page) => setDetailPage(page),
          }}
        />
      </Modal>
    </section>
  );
}
