import { Alert, App, Button, Card, Col, Input, Popconfirm, Row, Select, Space, Statistic, Table, Tabs, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminOutboxMessage, OperationsCenter, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

function statusTag(status: string) {
  const map: Record<string, { color: string; label: string }> = {
    completed: { color: 'green', label: '已完成' }, inProgress: { color: 'blue', label: '进行中' }, planned: { color: 'default', label: '规划中' },
    Processed: { color: 'green', label: '已处理' }, Pending: { color: 'gold', label: '待处理' }, Failed: { color: 'red', label: '失败' },
  };
  const item = map[status] ?? { color: 'default', label: status };
  return <Tag color={item.color}>{item.label}</Tag>;
}

export function OperationsCenterPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [outboxSearch, setOutboxSearch] = useState('');
  const [outboxStatus, setOutboxStatus] = useState<string | undefined>();
  const [outboxPage, setOutboxPage] = useState(1);
  const [outboxPageSize, setOutboxPageSize] = useState(20);

  const centerQuery = useQuery({ queryKey: ['admin-operations-center'], queryFn: () => apiRequest<OperationsCenter>('/admin/operations-center') });
  const outboxQuery = useQuery({
    queryKey: ['admin-outbox', outboxPage, outboxPageSize, outboxSearch, outboxStatus],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(outboxPage), pageSize: String(outboxPageSize) });
      if (outboxSearch.trim()) params.set('search', outboxSearch.trim());
      if (outboxStatus) params.set('status', outboxStatus);
      return apiRequest<PagedResult<AdminOutboxMessage>>(`/admin/outbox?${params.toString()}`);
    },
  });

  const retryOutbox = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/outbox/${id}/retry`, { method: 'POST' }),
    onSuccess: async () => {
      message.success('消息已重新入队');
      await queryClient.invalidateQueries({ queryKey: ['admin-outbox'] });
    },
    onError: (error: Error) => message.error(error.message),
  });
  const retryFailed = useMutation({
    mutationFn: async () => apiRequest<{ retried: number }>('/admin/outbox/retry-failed', { method: 'POST' }),
    onSuccess: async (result) => {
      message.success(`已重新入队 ${result.retried} 条失败消息`);
      await queryClient.invalidateQueries({ queryKey: ['admin-outbox'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const outboxColumns: ColumnsType<AdminOutboxMessage> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '消息类型', dataIndex: 'eventType', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '消息编号', dataIndex: 'eventId', width: 250, ellipsis: true },
    { title: '状态', dataIndex: 'status', width: 100, render: statusTag },
    { title: '重试', dataIndex: 'retryCount', width: 70, align: 'right' },
    { title: '最后错误', dataIndex: 'lastError', ellipsis: true, render: (value?: string) => value || '—' },
    { title: '创建时间', dataIndex: 'createdAt', width: 180, render: (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    { title: '处理时间', dataIndex: 'processedAt', width: 180, render: (value?: string | null) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    { title: '操作', width: 100, fixed: 'right', render: (_, item) => item.status === 'Processed' ? <Typography.Text type="secondary">—</Typography.Text> : <Button size="small" loading={retryOutbox.isPending} onClick={() => retryOutbox.mutate(item.id)}>重试</Button> },
  ];

  const overview = centerQuery.data ? (
    <div>
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={12} xl={6}><Card><Statistic title="后台模块总数" value={centerQuery.data.summary.total} /></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card><Statistic title="已完成" value={centerQuery.data.summary.completed} valueStyle={{ color: '#389e0d' }} /></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card><Statistic title="待处理工单" value={centerQuery.data.summary.live.openTickets} valueStyle={{ color: '#d48806' }} /></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card><Statistic title="未解决风险事件" value={centerQuery.data.summary.live.openRiskEvents} valueStyle={{ color: '#cf1322' }} /></Card></Col>
      </Row>
      <Row gutter={16}>
        <Col xs={24}>
          {centerQuery.data.groups.map((group) => (
            <Card key={group.key} title={group.title} extra={<Typography.Text type="secondary">{group.description}</Typography.Text>} style={{ marginBottom: 16 }}>
              <Space direction="vertical" style={{ width: '100%' }}>
                {group.items.map((item) => <div key={item.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><div><Space>{statusTag(item.status)}<Typography.Text strong>{item.title}</Typography.Text></Space><div><Typography.Text type="secondary">{item.description}</Typography.Text></div></div></div>)}
              </Space>
            </Card>
          ))}
        </Col>
      </Row>
    </div>
  ) : null;

  const outbox = (
    <Card className="admin-table-card">
      <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索消息类型或编号" value={outboxSearch} onChange={(event) => { setOutboxSearch(event.target.value); setOutboxPage(1); }} style={{ width: 260 }} /><Select allowClear placeholder="全部状态" style={{ width: 130 }} value={outboxStatus} onChange={(value) => { setOutboxStatus(value); setOutboxPage(1); }} options={['Pending', 'Processing', 'Processed', 'Failed', 'Dead'].map((value) => ({ value, label: value }))} /><Typography.Text type="secondary">共 {outboxQuery.data?.total ?? 0} 条</Typography.Text><Popconfirm title="将所有失败消息重新入队？" onConfirm={() => retryFailed.mutate()}><Button loading={retryFailed.isPending}>重试全部失败</Button></Popconfirm></Space></div>
      {outboxQuery.error ? <Alert type="error" showIcon message={outboxQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Table<AdminOutboxMessage> rowKey="id" loading={outboxQuery.isLoading} columns={outboxColumns} dataSource={outboxQuery.data?.items ?? []} pagination={false} scroll={{ x: 1300 }} />
      <ServerPager page={outboxPage} pageSize={outboxPageSize} total={outboxQuery.data?.total ?? 0} onChange={setOutboxPage} onPageSizeChange={(size) => { setOutboxPageSize(size); setOutboxPage(1); }} />
    </Card>
  );

  return (
    <section>
      <div className="admin-page-head"><div><h1>运营中心</h1><p>查看后台模块状态与通知队列。</p></div></div>
      {centerQuery.error ? <Alert type="error" showIcon message={centerQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Tabs items={[{ key: 'overview', label: '运营总览', children: overview }, { key: 'outbox', label: '通知队列', children: outbox }]} />
    </section>
  );
}
