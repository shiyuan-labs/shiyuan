import { Alert, Button, Card, Col, Descriptions, Row, Select, Space, Statistic, Table, Tabs, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { FinanceReport, ReconciliationIssue, ReconciliationResult } from '../api/types';

function money(value?: number) {
  return `¥${(value ?? 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function FinancePage() {
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const reportQuery = useQuery({
    queryKey: ['admin-finance-report', range],
    queryFn: () => apiRequest<FinanceReport>(`/admin/finance-report?range=${range}`),
  });
  const reconciliationQuery = useQuery({
    queryKey: ['admin-reconciliation'],
    queryFn: () => apiRequest<ReconciliationResult>('/admin/reconciliation'),
    enabled: false,
  });

  const issueColumns: ColumnsType<ReconciliationIssue> = [
    { title: '检查项', dataIndex: 'check', width: 180, render: (value?: string, item?: ReconciliationIssue) => value || String(item?.type ?? '—') },
    { title: '级别', dataIndex: 'severity', width: 100, render: (value?: string) => value ? <Tag color={value === 'High' || value === 'Critical' ? 'red' : 'orange'}>{value}</Tag> : '—' },
    { title: '说明', dataIndex: 'message', render: (value?: string, item?: ReconciliationIssue) => value || item?.detail as string || JSON.stringify(item) },
  ];

  const summary = reportQuery.data?.summary;
  const starsPerCny = reportQuery.data?.starsPerCny ?? 1;
  const maxTrend = Math.max(1, ...(reportQuery.data?.trend ?? []).map((point) => Math.max(point.grossRevenue, point.netRevenue, 0)));

  const overview = (
    <div>
      <Space style={{ marginBottom: 16 }} wrap><Select value={range} onChange={setRange} options={[{ value: '7d', label: '近 7 天' }, { value: '30d', label: '近 30 天' }, { value: '90d', label: '近 90 天' }]} /><Typography.Text type="secondary">统计已支付订单与已通过退款；金额按 1 元 = {starsPerCny} 星币折算为人民币。</Typography.Text></Space>
      {reportQuery.error ? <Alert type="error" showIcon message={reportQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={12} xl={6}><Card><Statistic title="净收入" value={money(summary?.netRevenue)} valueStyle={{ color: '#1677ff' }} /></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card><Statistic title="毛收入" value={money(summary?.grossRevenue)} /></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card><Statistic title="退款金额" value={money(summary?.refundAmount)} valueStyle={{ color: '#cf1322' }} /></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card><Statistic title="客单价 ARPU" value={money(summary?.arpu)} /></Card></Col>
      </Row>
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={8}><Card><Statistic title="已支付订单" value={summary?.paidOrders ?? 0} /></Card></Col>
        <Col xs={24} sm={8}><Card><Statistic title="资源收入" value={money(summary?.resourceRevenue)} /></Card></Col>
        <Col xs={24} sm={8}><Card><Statistic title="会员收入" value={money(summary?.membershipRevenue)} /></Card></Col>
      </Row>
      <Card title="收入趋势" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 180, overflowX: 'auto', paddingBottom: 4 }}>
          {(reportQuery.data?.trend ?? []).map((point) => (
            <div key={point.period} title={`${point.period} 净收入 ${money(point.netRevenue)} / 毛收入 ${money(point.grossRevenue)} / 订单 ${point.paidOrders}`} style={{ flex: '0 0 18px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
              <div style={{ height: `${Math.max(2, (point.netRevenue / maxTrend) * 100)}%`, background: '#1677ff', borderRadius: '3px 3px 0 0' }} />
            </div>
          ))}
        </div>
        <Typography.Text type="secondary">{reportQuery.data?.trend[0]?.period} 至 {reportQuery.data?.trend[reportQuery.data.trend.length - 1]?.period}</Typography.Text>
      </Card>
      <Card title="资源收入排行">
        <Table rowKey={(item) => String(item.resourceId ?? item.title)} loading={reportQuery.isLoading} pagination={false} dataSource={reportQuery.data?.topResources ?? []} columns={[
          { title: '资源', dataIndex: 'title' },
          { title: '销售额', dataIndex: 'revenue', width: 160, align: 'right', render: money },
          { title: '销量', dataIndex: 'sales', width: 100, align: 'right' },
        ]} />
      </Card>
    </div>
  );

  const reconciliation = (
    <div>
      <Card style={{ marginBottom: 16 }}>
        <Space direction="vertical" size="middle">
          <Typography.Text>检查支付流水、订单状态与钱包余额是否一致。</Typography.Text>
          <Button type="primary" loading={reconciliationQuery.isFetching} onClick={() => reconciliationQuery.refetch()}>运行对账</Button>
          {reconciliationQuery.data ? <Descriptions size="small" column={2} items={[{ key: 'checkedAt', label: '检查时间', children: new Date(reconciliationQuery.data.checkedAt).toLocaleString('zh-CN', { hour12: false }) }, { key: 'count', label: '问题数', children: reconciliationQuery.data.issueCount }]} /> : null}
        </Space>
      </Card>
      {reconciliationQuery.error ? <Alert type="error" showIcon message={reconciliationQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      {reconciliationQuery.data ? (reconciliationQuery.data.issueCount === 0 ? <Alert type="success" showIcon message="对账通过，未发现异常" /> : <Card title="对账问题"><Table<ReconciliationIssue> rowKey={(item) => JSON.stringify(item)} columns={issueColumns} dataSource={reconciliationQuery.data.issues} pagination={false} /></Card>) : null}
    </div>
  );

  return (
    <section>
      <div className="admin-page-head"><div><h1>财务与对账</h1><p>查看收入趋势并运行资金对账。</p></div></div>
      <Tabs items={[{ key: 'overview', label: '财务概览', children: overview }, { key: 'reconciliation', label: '对账', children: reconciliation }]} />
    </section>
  );
}
