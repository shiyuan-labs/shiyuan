import { Alert, App, Button, Card, Form, Input, Modal, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminUnbanAppeal, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

const statusLabels: Record<string, { label: string; color: string }> = {
  Pending: { label: '待审核', color: 'gold' },
  Approved: { label: '已通过', color: 'green' },
  Rejected: { label: '已驳回', color: 'red' },
};

export function UnbanAppealsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | undefined>('Pending');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [reviewing, setReviewing] = useState<{ appeal: AdminUnbanAppeal; status: 'Approved' | 'Rejected' } | null>(null);
  const [form] = Form.useForm<{ note: string }>();

  const query = useQuery({
    queryKey: ['admin-unban-appeals', page, pageSize, search, status],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      return apiRequest<PagedResult<AdminUnbanAppeal>>(`/admin/unban-appeals?${params.toString()}`);
    },
  });

  const review = useMutation({
    mutationFn: async (input: { id: number; status: 'Approved' | 'Rejected'; note: string }) =>
      apiRequest(`/admin/unban-appeals/${input.id}`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: async (_, input) => {
      message.success(input.status === 'Approved' ? '解封申请已通过，账号已恢复' : '解封申请已驳回');
      setReviewing(null);
      form.resetFields();
      await queryClient.invalidateQueries({ queryKey: ['admin-unban-appeals'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const columns: ColumnsType<AdminUnbanAppeal> = [
    { title: '用户', width: 180, render: (_, item) => <div><div>{item.userName}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.userEmail}</Typography.Text></div> },
    { title: '真实姓名', dataIndex: 'realName', width: 100 },
    { title: '身份证号', dataIndex: 'idCardMasked', width: 180, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '违规次数', dataIndex: 'violationCount', width: 90, align: 'right' },
    { title: '封禁原因', dataIndex: 'banReason', width: 210, ellipsis: true, render: (value?: string) => value || '—' },
    {
      title: '申请状态',
      dataIndex: 'status',
      width: 100,
      render: (value: string) => {
        const item = statusLabels[value] ?? { label: value, color: 'default' };
        return <Tag color={item.color}>{item.label}</Tag>;
      },
    },
    { title: '协议版本', dataIndex: 'agreementVersion', width: 110 },
    { title: '申请时间', dataIndex: 'createdAt', width: 170, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
    { title: '审核备注', dataIndex: 'reviewNote', width: 200, ellipsis: true, render: (value?: string) => value || '—' },
    {
      title: '操作',
      width: 160,
      fixed: 'right',
      render: (_, item) => item.status === 'Pending' ? (
        <Space size={4}>
          <Button size="small" type="primary" onClick={() => { setReviewing({ appeal: item, status: 'Approved' }); form.resetFields(); }}>通过</Button>
          <Button size="small" danger onClick={() => { setReviewing({ appeal: item, status: 'Rejected' }); form.resetFields(); }}>驳回</Button>
        </Space>
      ) : <Typography.Text type="secondary">已处理</Typography.Text>,
    },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>解封申请</h1><p>每个封禁账号仅可提交一次解封申请。通过后会清空封禁状态并重置违规次数。</p></div></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索用户、邮箱或真实姓名" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 280 }} />
            <Select allowClear placeholder="全部状态" style={{ width: 130 }} value={status} onChange={(value) => { setStatus(value); setPage(1); }} options={Object.entries(statusLabels).map(([value, item]) => ({ value, label: item.label }))} />
            <Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text>
          </Space>
        </div>
        <Table<AdminUnbanAppeal> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1400 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal
        open={Boolean(reviewing)}
        title={reviewing?.status === 'Approved' ? `通过解封申请 · ${reviewing?.appeal.userName ?? ''}` : `驳回解封申请 · ${reviewing?.appeal.userName ?? ''}`}
        okText={reviewing?.status === 'Approved' ? '确认解封' : '确认驳回'}
        cancelText="取消"
        okButtonProps={reviewing?.status === 'Rejected' ? { danger: true } : undefined}
        confirmLoading={review.isPending}
        onCancel={() => { if (!review.isPending) { setReviewing(null); form.resetFields(); } }}
        onOk={() => form.submit()}
      >
        <p style={{ color: '#6c6c66', lineHeight: 1.7 }}>
          真实姓名：{reviewing?.appeal.realName} · 身份证号：{reviewing?.appeal.idCardMasked}
        </p>
        <Form<{ note: string }> form={form} layout="vertical" onFinish={(values) => {
          if (reviewing) review.mutate({ id: reviewing.appeal.id, status: reviewing.status, note: values.note ?? '' });
        }}>
          <Form.Item name="note" label="审核备注" rules={reviewing?.status === 'Rejected' ? [{ required: true, message: '驳回时请填写原因' }] : []}>
            <Input.TextArea rows={3} maxLength={300} showCount placeholder={reviewing?.status === 'Approved' ? '可选：解封说明' : '请填写驳回原因，用户会收到通知'} />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
