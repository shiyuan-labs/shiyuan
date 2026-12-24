import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminPaymentChannel, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type ChannelForm = {
  name: string; code: string; provider: string; description: string; badge: string;
  sortOrder: number; isActive: boolean; supportsResource: boolean; supportsMembership: boolean;
};
const emptyForm: ChannelForm = { name: '', code: '', provider: 'wallet', description: '', badge: '', sortOrder: 0, isActive: true, supportsResource: true, supportsMembership: true };

export function PaymentChannelsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminPaymentChannel | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<ChannelForm>();

  const query = useQuery({
    queryKey: ['admin-payment-channels', page, pageSize, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PagedResult<AdminPaymentChannel>>(`/admin/payment-channels?${params.toString()}`);
    },
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
  const channels = query.data?.items ?? [];
  const activeOnlineChannels = channels.filter((channel) =>
    channel.isActive !== false
    && channel.provider?.toLowerCase() !== 'wallet');
  const activeOnlineNames = activeOnlineChannels.map((channel) => channel.name).join('、');
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-payment-channels'] });
  const save = useMutation({
    mutationFn: async (input: ChannelForm & { id?: number }) => apiRequest(input.id ? `/admin/payment-channels/${input.id}` : '/admin/payment-channels', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success(editing ? '支付通道已更新' : '支付通道已创建'); close(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/payment-channels/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('支付通道已删除'); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });

  function close() { setEditing(null); setCreating(false); form.resetFields(); }
  function open(item?: AdminPaymentChannel) {
    if (item) { setEditing(item); setCreating(false); form.setFieldsValue({ name: item.name, code: item.code, provider: item.provider, description: item.description ?? '', badge: item.badge ?? '', sortOrder: item.sortOrder, isActive: item.isActive !== false, supportsResource: item.supportsResource !== false, supportsMembership: item.supportsMembership !== false }); }
    else { setEditing(null); setCreating(true); form.setFieldsValue(emptyForm); }
  }

  const columns: ColumnsType<AdminPaymentChannel> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '名称', dataIndex: 'name', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: '编码', dataIndex: 'code', width: 140, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '支付提供方', dataIndex: 'provider', width: 130, render: (value?: string) => value === 'Yipay' ? '易支付（Yipay）' : (value || '—') },
    { title: '资源', dataIndex: 'supportsResource', width: 80, render: (value?: boolean) => value === false ? '—' : <Tag color="blue">支持</Tag> },
    { title: '会员', dataIndex: 'supportsMembership', width: 80, render: (value?: boolean) => value === false ? '—' : <Tag color="blue">支持</Tag> },
    { title: '状态', dataIndex: 'isActive', width: 90, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    { title: '操作', width: 150, render: (_, item) => <Space size={4}><Button size="small" onClick={() => open(item)}>编辑</Button><Popconfirm title="确认删除该支付通道？" onConfirm={() => remove.mutate(item.id)}><Button size="small" danger loading={remove.isPending}>删除</Button></Popconfirm></Space> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>支付通道</h1><p>维护前台可见的支付方式。</p></div><Button type="primary" onClick={() => open()}>新建通道</Button></div>
      <Alert
        type={activeOnlineChannels.length > 0 ? 'success' : 'info'}
        showIcon
        style={{ marginBottom: 16 }}
        message={activeOnlineChannels.length > 0
          ? `已启用在线支付：${activeOnlineNames}`
          : '当前仅启用余额支付'}
        description="用户端只会展示已启用且支持对应订单类型的支付通道；修改后点击刷新即可看到最新状态。"
        action={<Button size="small" onClick={() => void query.refetch()} loading={query.isFetching}>刷新</Button>}
      />
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索名称、编码或支付提供方" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 260 }} /><Button size="small" onClick={() => void query.refetch()} loading={query.isFetching}>刷新</Button><Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text></Space></div>
        <Table<AdminPaymentChannel> rowKey="id" loading={query.isLoading} columns={columns} dataSource={channels} pagination={false} scroll={{ x: 900 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal open={Boolean(editing) || creating} title={editing ? `编辑支付通道 #${editing.id}` : '新建支付通道'} okText={editing ? '保存' : '创建'} cancelText="取消" confirmLoading={save.isPending} onCancel={() => { if (!save.isPending) close(); }} onOk={() => form.submit()}>
        <Form<ChannelForm> form={form} layout="vertical" onFinish={(values) => save.mutate({ ...values, id: editing?.id })}>
          <Space.Compact block><Form.Item name="name" label="名称" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="code" label="编码" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Space.Compact block><Form.Item name="provider" label="支付提供方" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="badge" label="角标" style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item><Form.Item name="sortOrder" label="排序" style={{ flex: 1, marginLeft: 12 }}><InputNumber style={{ width: '100%' }} /></Form.Item></Space.Compact>
          <Form.Item name="description" label="描述"><Input.TextArea rows={3} /></Form.Item>
          <Space size={24}><Form.Item name="isActive" label="启用" valuePropName="checked"><Switch /></Form.Item><Form.Item name="supportsResource" label="支持资源" valuePropName="checked"><Switch /></Form.Item><Form.Item name="supportsMembership" label="支持会员" valuePropName="checked"><Switch /></Form.Item></Space>
        </Form>
      </Modal>
    </section>
  );
}
