import { Alert, Card, Input, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminDeliveryOpenLog, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

export function DeliveryOpenLogsPage() {
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const query = useQuery({
    queryKey: ['admin-delivery-open-logs', page, pageSize, search, result],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (result) params.set('result', result);
      return apiRequest<PagedResult<AdminDeliveryOpenLog>>(`/admin/delivery-open-logs?${params.toString()}`);
    },
  });

  const columns: ColumnsType<AdminDeliveryOpenLog> = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '用户', width: 190, render: (_, item) => <div><div>{item.userName}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.userEmail}</Typography.Text></div> },
    { title: '资源', width: 200, render: (_, item) => <div><div>{item.resourceTitle}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.resourceSlug}</Typography.Text></div> },
    { title: '订单', dataIndex: 'orderNo', width: 190, render: (value?: string | null) => value || '—' },
    { title: '结果', dataIndex: 'result', width: 90, render: (value: string) => <Tag color={value === 'Success' ? 'green' : 'red'}>{value === 'Success' ? '成功' : '失败'}</Tag> },
    { title: '说明', dataIndex: 'message', width: 180, render: (value?: string) => value || '—' },
    { title: 'IP', dataIndex: 'ipAddress', width: 140, render: (value?: string) => value || '—' },
    { title: 'User-Agent', dataIndex: 'userAgent', width: 240, ellipsis: true, render: (value?: string) => value || '—' },
    { title: '时间', dataIndex: 'createdAt', width: 180, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>交付打开历史</h1><p>记录每次交付链接打开的时间、IP、设备与结果，便于排查“打不开/次数异常”类工单。</p></div></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索用户、资源、订单、IP 或说明" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 320 }} />
            <Select allowClear placeholder="全部结果" style={{ width: 130 }} value={result} onChange={(value) => { setResult(value); setPage(1); }} options={[{ value: 'Success', label: '成功' }, { value: 'Failed', label: '失败' }]} />
            <Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text>
          </Space>
        </div>
        <Table<AdminDeliveryOpenLog> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1500 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
    </section>
  );
}
