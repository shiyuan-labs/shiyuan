import { Alert, Card, Input, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminPaymentAttempt, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

const statusColors: Record<string, string> = { Created: 'gold', Succeeded: 'green', Failed: 'red' };
const statusLabels: Record<string, string> = { Created: '已创建', Succeeded: '成功', Failed: '失败' };

export function PaymentAttemptsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const query = useQuery({
    queryKey: ['admin-payment-attempts', page, pageSize, search, status],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      return apiRequest<PagedResult<AdminPaymentAttempt>>(`/admin/payment-attempts?${params.toString()}`);
    },
  });

  const columns: ColumnsType<AdminPaymentAttempt> = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '订单号', dataIndex: 'orderNo', width: 210, render: (value: string) => <Typography.Text copyable>{value}</Typography.Text> },
    { title: '用户', width: 190, render: (_, item) => <div><div>{item.userName}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.userEmail}</Typography.Text></div> },
    { title: '渠道', dataIndex: 'provider', width: 100 },
    { title: '渠道流水', dataIndex: 'providerReference', width: 170, ellipsis: true, render: (value?: string) => value || '—' },
    { title: '金额', dataIndex: 'amount', width: 110, align: 'right', render: (value: number) => Number(value).toFixed(2) },
    { title: '状态', dataIndex: 'status', width: 100, render: (value: string) => <Tag color={statusColors[value] ?? 'default'}>{statusLabels[value] ?? value}</Tag> },
    {
      title: '错误',
      width: 260,
      render: (_, item) => item.errorMessage ? <div><Tag color="red">{item.errorCode || 'Error'}</Tag><div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.errorMessage}</Typography.Text></div></div> : '—',
    },
    { title: '防重复编号', dataIndex: 'idempotencyKey', width: 230, ellipsis: true },
    { title: '创建时间', dataIndex: 'createdAt', width: 180, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
    { title: '完成时间', dataIndex: 'completedAt', width: 180, render: (value?: string | null) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>支付尝试</h1><p>记录每次支付请求的渠道、防重复编号、结果与失败原因，用于排查重复支付、超时和对账差异。</p></div></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索订单、用户、渠道或错误" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 300 }} />
            <Select allowClear placeholder="全部状态" style={{ width: 130 }} value={status} onChange={(value) => { setStatus(value); setPage(1); }} options={Object.entries(statusLabels).map(([value, label]) => ({ value, label }))} />
            <Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text>
          </Space>
        </div>
        <Table<AdminPaymentAttempt> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1600 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
    </section>
  );
}
