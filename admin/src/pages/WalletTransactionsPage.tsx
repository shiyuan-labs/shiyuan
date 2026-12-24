import { Alert, Card, Input, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminWalletTransaction, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

const typeLabels: Record<string, string> = { Payment: '支付', Refund: '退款', Recharge: '充值', AdminAdjustment: '后台调整', CheckIn: '签到奖励', RechargeRefund: '充值退款' };
const typeColors: Record<string, string> = { Payment: 'red', Refund: 'green', Recharge: 'blue', AdminAdjustment: 'gold', CheckIn: 'purple', RechargeRefund: 'volcano' };

export function WalletTransactionsPage() {
  const [search, setSearch] = useState('');
  const [type, setType] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const query = useQuery({
    queryKey: ['admin-wallet-transactions', page, pageSize, search, type],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (type) params.set('type', type);
      return apiRequest<PagedResult<AdminWalletTransaction>>(`/admin/wallet-transactions?${params.toString()}`);
    },
  });

  const columns: ColumnsType<AdminWalletTransaction> = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    {
      title: '用户',
      width: 190,
      render: (_, item) => <div><div>{item.userName}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.userEmail}</Typography.Text></div>,
    },
    { title: '类型', dataIndex: 'type', width: 100, render: (value: string) => <Tag color={typeColors[value] ?? 'default'}>{typeLabels[value] ?? value}</Tag> },
    { title: '金额', dataIndex: 'amount', width: 110, align: 'right', render: (value: number) => <span style={{ color: value < 0 ? '#cf1322' : '#389e0d' }}>{value > 0 ? '+' : ''}{Number(value).toFixed(2)}</span> },
    { title: '总余额', dataIndex: 'balanceAfter', width: 100, align: 'right', render: (value: number) => Number(value).toFixed(2) },
    { title: '签到币变动', dataIndex: 'checkInCoinAmount', width: 120, align: 'right', render: (value?: number) => value ? <span style={{ color: value < 0 ? '#cf1322' : '#389e0d' }}>{value > 0 ? '+' : ''}{Number(value).toFixed(2)}</span> : '—' },
    { title: '关联类型', dataIndex: 'referenceType', width: 150, render: (value?: string) => value || '—' },
    { title: '关联单号', width: 190, render: (_, item) => item.referenceNo || item.referenceId || '—' },
    { title: '防重复编号', dataIndex: 'idempotencyKey', width: 220, ellipsis: true, render: (value?: string) => value || '—' },
    { title: '备注', dataIndex: 'note', width: 220, ellipsis: true, render: (value?: string) => value || '—' },
    { title: '时间', dataIndex: 'createdAt', width: 180, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>钱包流水</h1><p>所有余额变动的事实账本，可按用户、单号、类型查询；金额为变动值，负数为扣款。</p></div></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索用户、单号或备注" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 280 }} />
            <Select allowClear placeholder="全部类型" style={{ width: 140 }} value={type} onChange={(value) => { setType(value); setPage(1); }} options={Object.entries(typeLabels).map(([value, label]) => ({ value, label }))} />
            <Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text>
          </Space>
        </div>
        <Table<AdminWalletTransaction> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1740 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
    </section>
  );
}
