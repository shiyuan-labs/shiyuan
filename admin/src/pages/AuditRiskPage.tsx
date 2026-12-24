import { Alert, App, Button, Card, Input, Modal, Select, Space, Table, Tabs, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminAuditLog, AdminRiskEvent, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

export function AuditRiskPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [resolving, setResolving] = useState<AdminRiskEvent | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(20);
  const [riskSearch, setRiskSearch] = useState('');
  const [riskStatus, setRiskStatus] = useState<string | undefined>();
  const [riskSeverity, setRiskSeverity] = useState<string | undefined>();
  const [riskPage, setRiskPage] = useState(1);
  const [riskPageSize, setRiskPageSize] = useState(20);

  const auditQuery = useQuery({
    queryKey: ['admin-audit-logs', auditPage, auditPageSize, auditSearch],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(auditPage), pageSize: String(auditPageSize) });
      if (auditSearch.trim()) params.set('search', auditSearch.trim());
      return apiRequest<PagedResult<AdminAuditLog>>(`/admin/audit-logs?${params.toString()}`);
    },
  });
  const riskQuery = useQuery({
    queryKey: ['admin-risk-events', riskPage, riskPageSize, riskSearch, riskStatus, riskSeverity],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(riskPage), pageSize: String(riskPageSize) });
      if (riskSearch.trim()) params.set('search', riskSearch.trim());
      if (riskStatus) params.set('status', riskStatus);
      if (riskSeverity) params.set('severity', riskSeverity);
      return apiRequest<PagedResult<AdminRiskEvent>>(`/admin/risk-events?${params.toString()}`);
    },
  });

  const resolveRisk = useMutation({
    mutationFn: async (input: { id: number; note: string }) => apiRequest(`/admin/risk-events/${input.id}/resolve`, { method: 'POST', body: JSON.stringify({ note: input.note }) }),
    onSuccess: async () => {
      message.success('风险事件已关闭');
      setResolving(null);
      setResolveNote('');
      await queryClient.invalidateQueries({ queryKey: ['admin-risk-events'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-operations-center'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const auditColumns: ColumnsType<AdminAuditLog> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '动作', dataIndex: 'action', width: 190, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '操作人', dataIndex: 'operatorName', width: 110, render: (value?: string, item?: AdminAuditLog) => value || `#${item?.operatorUserId ?? '—'}` },
    { title: '对象', width: 180, render: (_, item) => `${item.targetType || '—'}${item.targetId ? ` #${item.targetId}` : ''}` },
    { title: '详情', dataIndex: 'detail', ellipsis: true },
    { title: 'IP', dataIndex: 'ipAddress', width: 150, render: (value?: string) => value || '—' },
    { title: '时间', dataIndex: 'createdAt', width: 180, render: (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
  ];
  const riskColumns: ColumnsType<AdminRiskEvent> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '事件', dataIndex: 'eventType', width: 200, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '级别', dataIndex: 'severity', width: 90, render: (value: string) => <Tag color={value === 'Critical' || value === 'High' ? 'red' : value === 'Warning' ? 'orange' : 'blue'}>{value}</Tag> },
    { title: '摘要', dataIndex: 'summary', ellipsis: true },
    { title: '来源', width: 160, render: (_, item) => `${item.sourceType || '—'}${item.sourceId ? ` #${item.sourceId}` : ''}` },
    { title: '状态', dataIndex: 'status', width: 90, render: (value: string) => <Tag color={value === 'Resolved' ? 'green' : 'gold'}>{value === 'Resolved' ? '已解决' : '待处理'}</Tag> },
    { title: '时间', dataIndex: 'createdAt', width: 180, render: (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    { title: '操作', width: 100, render: (_, item) => item.status === 'Resolved' ? <Typography.Text type="secondary">已关闭</Typography.Text> : <Button size="small" onClick={() => { setResolving(item); setResolveNote(''); }}>关闭</Button> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>审计与风控</h1><p>查看后台敏感操作审计与登录/交易风险事件。</p></div></div>
      <Tabs
        items={[
          {
            key: 'audit',
            label: '审计日志',
            children: (
              <Card className="admin-table-card">
                <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索动作、操作人、对象或详情" value={auditSearch} onChange={(event) => { setAuditSearch(event.target.value); setAuditPage(1); }} style={{ width: 300 }} /><Typography.Text type="secondary">共 {auditQuery.data?.total ?? 0} 条</Typography.Text></Space></div>
                {auditQuery.error ? <Alert type="error" showIcon message={auditQuery.error.message} style={{ marginBottom: 16 }} /> : null}
                <Table<AdminAuditLog> rowKey="id" loading={auditQuery.isLoading} columns={auditColumns} dataSource={auditQuery.data?.items ?? []} pagination={false} scroll={{ x: 1200 }} />
                <ServerPager page={auditPage} pageSize={auditPageSize} total={auditQuery.data?.total ?? 0} onChange={setAuditPage} onPageSizeChange={(size) => { setAuditPageSize(size); setAuditPage(1); }} />
              </Card>
            ),
          },
          {
            key: 'risk',
            label: '风险事件',
            children: (
              <Card className="admin-table-card">
                <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索事件、摘要或来源" value={riskSearch} onChange={(event) => { setRiskSearch(event.target.value); setRiskPage(1); }} style={{ width: 280 }} /><Select allowClear placeholder="全部状态" style={{ width: 130 }} value={riskStatus} onChange={(value) => { setRiskStatus(value); setRiskPage(1); }} options={[{ value: 'Open', label: '待处理' }, { value: 'Resolved', label: '已解决' }]} /><Select allowClear placeholder="全部级别" style={{ width: 130 }} value={riskSeverity} onChange={(value) => { setRiskSeverity(value); setRiskPage(1); }} options={['Info', 'Low', 'Warning', 'Medium', 'High', 'Critical'].map((value) => ({ value, label: value }))} /><Typography.Text type="secondary">共 {riskQuery.data?.total ?? 0} 条</Typography.Text></Space></div>
                {riskQuery.error ? <Alert type="error" showIcon message={riskQuery.error.message} style={{ marginBottom: 16 }} /> : null}
                <Table<AdminRiskEvent> rowKey="id" loading={riskQuery.isLoading} columns={riskColumns} dataSource={riskQuery.data?.items ?? []} pagination={false} scroll={{ x: 1100 }} />
                <ServerPager page={riskPage} pageSize={riskPageSize} total={riskQuery.data?.total ?? 0} onChange={setRiskPage} onPageSizeChange={(size) => { setRiskPageSize(size); setRiskPage(1); }} />
              </Card>
            ),
          },
        ]}
      />
      <Modal
        open={Boolean(resolving)}
        title={`关闭风险事件 #${resolving?.id ?? ''}`}
        okText="确认关闭"
        cancelText="取消"
        confirmLoading={resolveRisk.isPending}
        onCancel={() => { if (!resolveRisk.isPending) { setResolving(null); setResolveNote(''); } }}
        onOk={() => { if (resolving) resolveRisk.mutate({ id: resolving.id, note: resolveNote }); }}
      >
        <p style={{ color: '#6c6c66', lineHeight: 1.7 }}>{resolving?.summary}</p>
        <Input.TextArea rows={3} maxLength={300} showCount placeholder="处理说明（可选）" value={resolveNote} onChange={(event) => setResolveNote(event.target.value)} />
      </Modal>
    </section>
  );
}
