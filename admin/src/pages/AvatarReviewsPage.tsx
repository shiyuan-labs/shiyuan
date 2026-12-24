import { Alert, App, Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminAvatarReview, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

const statusLabels: Record<string, { label: string; color: string }> = {
  PendingReview: { label: '待审核', color: 'gold' },
  Approved: { label: '已通过', color: 'green' },
  Rejected: { label: '已驳回', color: 'red' },
};

export function AvatarReviewsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string>('PendingReview');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [rejecting, setRejecting] = useState<AdminAvatarReview | null>(null);
  const [form] = Form.useForm<{ reason: string }>();

  const query = useQuery({
    queryKey: ['admin-avatar-reviews', page, pageSize, search, status],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), status });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PagedResult<AdminAvatarReview>>(`/admin/avatar-reviews?${params.toString()}`);
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin-avatar-reviews'] });
  const approve = useMutation({
    mutationFn: async (userId: number) => apiRequest(`/admin/avatar-reviews/${userId}/approve`, { method: 'POST' }),
    onSuccess: async () => { message.success('头像已通过审核'); await refresh(); },
    onError: (error: Error) => message.error(error.message),
  });
  const reject = useMutation({
    mutationFn: async (input: { userId: number; reason: string }) => apiRequest(`/admin/avatar-reviews/${input.userId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ status: 'Rejected', reason: input.reason }),
    }),
    onSuccess: async () => {
      message.success('头像已驳回，违规警告已发送');
      setRejecting(null);
      form.resetFields();
      await refresh();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const columns: ColumnsType<AdminAvatarReview> = [
    { title: '用户', width: 180, render: (_, item) => <div><div>{item.name}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.email}</Typography.Text></div> },
    {
      title: '待审核头像',
      width: 130,
      render: (_, item) => item.pendingAvatarUrl
        ? <img src={item.pendingAvatarUrl} alt={`${item.name} 待审核头像`} style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8, border: '1px solid #eee' }} />
        : <Typography.Text type="secondary">—</Typography.Text>,
    },
    {
      title: '当前公开头像',
      width: 110,
      render: (_, item) => item.avatarUrl ? <img src={item.avatarUrl} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 6 }} /> : '—',
    },
    {
      title: '审核状态',
      dataIndex: 'status',
      width: 110,
      render: (value: string) => {
        const item = statusLabels[value] ?? { label: value, color: 'default' };
        return <Tag color={item.color}>{item.label}</Tag>;
      },
    },
    { title: '初审说明', dataIndex: 'reason', width: 220, ellipsis: true, render: (value?: string) => value || '—' },
    { title: '违规次数', dataIndex: 'violationCount', width: 90, align: 'right' },
    { title: '账号', width: 90, render: (_, item) => item.banned ? <Tag color="red">已封禁</Tag> : <Tag color="green">正常</Tag> },
    { title: '提交时间', dataIndex: 'submittedAt', width: 170, render: (value?: string | null) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    {
      title: '操作',
      width: 170,
      fixed: 'right',
      render: (_, item) => item.status === 'PendingReview' ? (
        <Space size={4}>
          <Button size="small" type="primary" loading={approve.isPending} onClick={() => approve.mutate(item.id)}>通过</Button>
          <Button size="small" danger onClick={() => { setRejecting(item); form.resetFields(); }}>违规驳回</Button>
        </Space>
      ) : <Typography.Text type="secondary">已处理</Typography.Text>,
    },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>头像审核</h1><p>上传头像先经过系统初审；疑似头像进入这里人工复核。驳回会记录违规并发送警告，三次违规自动封禁账号。</p></div></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索用户名称或邮箱" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 260 }} />
            <Select value={status} onChange={(value) => { setStatus(value); setPage(1); }} style={{ width: 140 }} options={Object.entries(statusLabels).map(([value, item]) => ({ value, label: item.label }))} />
            <Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text>
          </Space>
        </div>
        <Table<AdminAvatarReview> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1200 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal
        open={Boolean(rejecting)}
        title={`违规驳回头像 · ${rejecting?.name ?? ''}`}
        okText="确认违规并警告"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        confirmLoading={reject.isPending}
        onCancel={() => { if (!reject.isPending) { setRejecting(null); form.resetFields(); } }}
        onOk={() => form.submit()}
      >
        <p style={{ color: '#6c6c66', lineHeight: 1.7 }}>驳回后该头像不会公开展示，并向用户发送一次违规警告。累计三次违规将自动封禁账号。</p>
        <Form<{ reason: string }> form={form} layout="vertical" onFinish={(values) => { if (rejecting) reject.mutate({ userId: rejecting.id, reason: values.reason }); }}>
          <Form.Item name="reason" label="违规原因" rules={[{ required: true, message: '请填写违规原因' }]}>
            <Input.TextArea rows={3} maxLength={200} showCount placeholder="例如：包含明显暴露、色情或违法内容" />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
