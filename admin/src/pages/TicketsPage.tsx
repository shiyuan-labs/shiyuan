import { Alert, App, Button, Card, Descriptions, Divider, Form, Grid, Input, Modal, Select, Space, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminTicket, AdminTicketDetail, AdminTicketResourceDetail, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type TicketForm = {
  status: string;
  priority: string;
  assignee: string;
  adminReply: string;
};

const quickReplies = [
  { label: '已收到，正在核查', text: '您好，已收到您的反馈，我们正在核查订单与交付记录，预计 24 小时内回复处理结果。' },
  { label: '请补充订单号', text: '您好，请补充订单号或截图，方便我们快速定位问题。' },
  { label: '链接已补发', text: '您好，交付链接已重新补发，请在个人中心-已购资源中打开；如仍无法访问请直接回复本工单。' },
  { label: '退款处理中', text: '您好，退款申请已进入审核流程，审核通过后金额将原路退回钱包，请留意账户变动。' },
  { label: '问题已解决', text: '您好，您反馈的问题已处理完成。如还有其他问题，欢迎随时联系我们。' },
];

function statusColor(status: string) {
  if (status === 'Resolved' || status === 'Closed') return 'green';
  if (status === 'Processing') return 'blue';
  return 'gold';
}

function priorityColor(priority: string) {
  if (priority === 'Urgent') return 'red';
  if (priority === 'High') return 'orange';
  if (priority === 'Low') return 'default';
  return 'blue';
}

const ticketStatusLabels: Record<string, string> = { Open: '待处理', Processing: '处理中', Resolved: '已解决', Closed: '已关闭' };
function formatTicketTime(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

const ticketPriorityLabels: Record<string, string> = { Low: '低', Medium: '普通', High: '高', Urgent: '紧急' };
const ticketCategoryLabels: Record<string, string> = { General: '通用', AfterSales: '售后', Refund: '退款', Delivery: '交付', License: '授权' };

function slaTag(ticket: AdminTicket) {
  if (ticket.firstRespondedAt) {
    return ticket.slaBreached ? <Tag color="red">超时响应</Tag> : <Tag color="green">已响应</Tag>;
  }
  if (ticket.status === 'Resolved' || ticket.status === 'Closed') return <Tag>已关闭</Tag>;
  if (ticket.slaBreached) return <Tag color="red">已超时</Tag>;
  return <Tag color="blue">{ticket.slaHours ?? 24}h 内首响</Tag>;
}

export function TicketsPage() {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminTicket | null>(null);
  const [resourceTicket, setResourceTicket] = useState<AdminTicket | null>(null);
  const [resourceDetail, setResourceDetail] = useState<AdminTicketResourceDetail | null>(null);
  const [resourceLoading, setResourceLoading] = useState(false);
  const [resourceError, setResourceError] = useState('');
  const [ticketDetail, setTicketDetail] = useState<AdminTicketDetail | null>(null);
  const [ticketDetailLoading, setTicketDetailLoading] = useState(false);
  const [ticketDetailError, setTicketDetailError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<TicketForm>();

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-tickets', page, pageSize, search, status],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      return apiRequest<PagedResult<AdminTicket>>(`/admin/tickets?${params.toString()}`);
    },
  });

  const update = useMutation({
    mutationFn: async (input: TicketForm & { id: number }) =>
      apiRequest(`/admin/tickets/${input.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: input.status,
          priority: input.priority,
          assignee: input.assignee,
          adminReply: input.adminReply,
        }),
      }),
    onSuccess: async () => {
      message.success('工单已更新');
      setEditing(null);
      setTicketDetail(null);
      form.resetFields();
      await queryClient.invalidateQueries({ queryKey: ['admin-tickets'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (mutationError: Error) => message.error(mutationError.message),
  });

  async function openResourceDetail(ticket: AdminTicket) {
    setResourceTicket(ticket);
    setResourceDetail(null);
    setResourceError('');
    setResourceLoading(true);
    try {
      const detail = await apiRequest<AdminTicketResourceDetail>(`/admin/tickets/${ticket.id}/resource`);
      setResourceDetail(detail);
    } catch (resourceReason: unknown) {
      setResourceError(resourceReason instanceof Error ? resourceReason.message : '资源状态加载失败');
    } finally {
      setResourceLoading(false);
    }
  }

  const openEditor = (ticket: AdminTicket) => {
    setEditing(ticket);
    setTicketDetail(null);
    setTicketDetailError('');
    setTicketDetailLoading(true);
    form.setFieldsValue({
      status: ticket.status,
      priority: ticket.priority,
      assignee: ticket.assignee ?? '',
      adminReply: ticket.adminReply ?? '',
    });
    void apiRequest<AdminTicketDetail>(`/admin/tickets/${ticket.id}`)
      .then((detail) => setTicketDetail(detail))
      .catch((detailError: Error) => setTicketDetailError(detailError.message))
      .finally(() => setTicketDetailLoading(false));
  };

  const columns: ColumnsType<AdminTicket> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '主题', dataIndex: 'subject', ellipsis: true },
    {
      title: '关联资源/订单',
      width: 240,
      render: (_, ticket) => (
        <div>
          {ticket.resourceSlug || ticket.orderNo ? (
            <Button type="link" size="small" style={{ height: 'auto', padding: 0 }} onClick={() => void openResourceDetail(ticket)}>
              {ticket.resourceTitle || ticket.resourceSlug || '查看关联订单'}
            </Button>
          ) : '—'}
          {ticket.orderNo ? <div><Typography.Text type="secondary" copyable={{ text: ticket.orderNo }} style={{ fontSize: 12 }}>{ticket.orderNo}</Typography.Text></div> : null}
        </div>
      ),
    },
    { title: '分类', dataIndex: 'category', width: 100, render: (value: string) => ticketCategoryLabels[value] ?? value },
    { title: '优先级', dataIndex: 'priority', width: 90, render: (value: string) => <Tag color={priorityColor(value)}>{ticketPriorityLabels[value] ?? value}</Tag> },
    { title: '状态', dataIndex: 'status', width: 110, render: (value: string) => <Tag color={statusColor(value)}>{ticketStatusLabels[value] ?? value}</Tag> },
    { title: '负责人', dataIndex: 'assignee', width: 120, render: (value?: string) => value || '—' },
    { title: '首次响应时限', width: 120, render: (_, ticket) => slaTag(ticket) },
    { title: '创建时间', dataIndex: 'createdAt', width: 180, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
    { title: '操作', width: 90, render: (_, ticket) => <Button size="small" onClick={() => openEditor(ticket)}>处理</Button> },
  ];

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>工单管理</h1><p>客服工单状态、优先级、负责人和回复；退款工单会关联退款单。</p></div>
      </div>
      {error ? <Alert type="error" showIcon message={error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索工单主题或内容" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 260 }} />
            <Select allowClear placeholder="全部状态" value={status} onChange={(value) => { setStatus(value); setPage(1); }} style={{ width: 140 }} options={['Open', 'Processing', 'Resolved', 'Closed'].map((value) => ({ value, label: ticketStatusLabels[value] }))} />
            <Typography.Text type="secondary">共 {data?.total ?? 0} 条</Typography.Text>
          </Space>
        </div>
        {isMobile ? (
          <div className="admin-mobile-records" aria-label="工单列表">
            {(data?.items ?? []).map((ticket) => (
              <Card key={ticket.id} size="small" className="admin-mobile-record" loading={isLoading}>
                <div className="admin-mobile-record__head">
                  <Typography.Text type="secondary">#{ticket.id}</Typography.Text>
                  <Space size={4} wrap>
                    <Tag color={statusColor(ticket.status)}>{ticketStatusLabels[ticket.status] ?? ticket.status}</Tag>
                    <Tag color={priorityColor(ticket.priority)}>{ticketPriorityLabels[ticket.priority] ?? ticket.priority}</Tag>
                  </Space>
                </div>
                <strong className="admin-mobile-record__title">{ticket.subject}</strong>
                <div className="admin-mobile-record__meta">
                  <span>{ticketCategoryLabels[ticket.category] ?? ticket.category}</span>
                  <span>负责人 {ticket.assignee || '—'}</span>
                  <span>{slaTag(ticket)}</span>
                </div>
                <div className="admin-mobile-record__meta">
                  {ticket.resourceSlug || ticket.orderNo ? <Button type="link" size="small" style={{ height: 'auto', padding: 0 }} onClick={() => void openResourceDetail(ticket)}>{ticket.resourceTitle || '查看资源/订单状态'}</Button> : null}
                  {ticket.orderNo ? <Typography.Text type="secondary" copyable={{ text: ticket.orderNo }}>{ticket.orderNo}</Typography.Text> : null}
                  <span>{new Date(ticket.createdAt).toLocaleString('zh-CN', { hour12: false })}</span>
                </div>
                <Button size="small" onClick={() => openEditor(ticket)}>处理工单</Button>
              </Card>
            ))}
            {!isLoading && (data?.items.length ?? 0) === 0 ? <Typography.Text type="secondary">没有匹配的工单</Typography.Text> : null}
          </div>
        ) : (
          <Table<AdminTicket>
            rowKey="id"
            loading={isLoading}
            columns={columns}
            dataSource={data?.items ?? []}
            pagination={false}
            scroll={{ x: 1200 }}
          />
        )}
        <ServerPager page={page} pageSize={pageSize} total={data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal
        open={Boolean(editing)}
        title={`处理工单 #${editing?.id ?? ''}`}
        width={860}
        okText="保存"
        cancelText="取消"
        confirmLoading={update.isPending}
        onCancel={() => { if (!update.isPending) { setEditing(null); setTicketDetail(null); setTicketDetailError(''); form.resetFields(); } }}
        onOk={() => form.submit()}
      >
        {ticketDetailLoading ? <div style={{ padding: 24, textAlign: 'center' }}><Spin /></div> : null}
        {ticketDetailError ? <Alert type="error" showIcon message={ticketDetailError} style={{ marginBottom: 16 }} /> : null}
        {ticketDetail ? (
          <div style={{ display: 'grid', gap: 16, marginBottom: 8 }}>
            <Descriptions title="工单内容" bordered size="small" column={2} items={[
              { key: 'subject', label: '主题', span: 2, children: ticketDetail.ticket.subject },
              { key: 'user', label: '用户', children: ticketDetail.user?.name || '—' },
              { key: 'email', label: '邮箱', children: ticketDetail.user?.email || '—' },
              { key: 'created', label: '创建时间', children: formatTicketTime(ticketDetail.ticket.createdAt) },
              { key: 'updated', label: '更新时间', children: formatTicketTime(ticketDetail.ticket.updatedAt) },
              { key: 'content', label: '问题描述', span: 2, children: <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{ticketDetail.ticket.content || '暂无问题描述'}</Typography.Paragraph> },
              { key: 'order', label: '关联订单', children: ticketDetail.order ? `${ticketDetail.order.orderNo} · ${ticketDetail.order.title}` : '—' },
              { key: 'resources', label: '关联资源', span: 2, children: ticketDetail.resources.length > 0 ? ticketDetail.resources.map((resource) => <Tag key={resource.id}>{resource.title}</Tag>) : '—' },
            ]} />

            <div>
              <Typography.Title level={5} style={{ marginTop: 0 }}>沟通记录</Typography.Title>
              {ticketDetail.messages.length === 0 ? <Typography.Text type="secondary">暂无回复记录</Typography.Text> : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {ticketDetail.messages.map((message) => (
                    <div key={message.id} style={{ border: '1px solid #f0f0f0', borderRadius: 8, padding: 10, background: message.senderRole === 'Admin' ? '#f6ffed' : message.senderRole === 'System' ? '#fafafa' : '#f0f5ff' }}>
                      <Space wrap size={6}>
                        <Tag color={message.senderRole === 'Admin' ? 'green' : message.senderRole === 'System' ? 'default' : 'blue'}>
                          {message.senderRole === 'Admin' ? '客服' : message.senderRole === 'System' ? '系统' : '用户'}
                        </Tag>
                        <Typography.Text strong>{message.senderName || '—'}</Typography.Text>
                        <Typography.Text type="secondary">{formatTicketTime(message.createdAt)}</Typography.Text>
                      </Space>
                      <Typography.Paragraph style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{message.content}</Typography.Paragraph>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <Typography.Title level={5} style={{ marginTop: 0 }}>状态记录</Typography.Title>
              {ticketDetail.statusHistory.length === 0 ? <Typography.Text type="secondary">暂无状态变更记录</Typography.Text> : (
                <div style={{ display: 'grid', gap: 6 }}>
                  {ticketDetail.statusHistory.map((history) => (
                    <Typography.Text key={history.id} type="secondary">
                      {formatTicketTime(history.createdAt)} · {history.changedByName || (history.changedByRole === 'Admin' ? '客服' : history.changedByRole === 'User' ? '用户' : '系统')}：
                      {ticketStatusLabels[history.fromStatus] ?? history.fromStatus} → {ticketStatusLabels[history.toStatus] ?? history.toStatus}
                      {history.note ? `；${history.note}` : ''}
                    </Typography.Text>
                  ))}
                </div>
              )}
            </div>
            <Divider style={{ margin: '4px 0' }} />
          </div>
        ) : null}
        <Form<TicketForm> form={form} layout="vertical" onFinish={(values) => {
          if (editing) update.mutate({ ...values, id: editing.id });
        }}>
          <Space.Compact block>
            <Form.Item name="status" label="状态" style={{ flex: 1 }}>
              <Select options={['Open', 'Processing', 'Resolved', 'Closed'].map((value) => ({ value, label: ticketStatusLabels[value] }))} />
            </Form.Item>
            <Form.Item name="priority" label="优先级" style={{ flex: 1, marginLeft: 12 }}>
              <Select options={['Low', 'Medium', 'High', 'Urgent'].map((value) => ({ value, label: ticketPriorityLabels[value] }))} />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="assignee" label="负责人">
            <Input placeholder="例如：售后专员A" />
          </Form.Item>
          <Form.Item label="常用回复" htmlFor="ticket-quick-reply">
            <Select
              id="ticket-quick-reply"
              allowClear
              placeholder="选择后插入到回复内容"
              options={quickReplies.map((item) => ({ value: item.text, label: item.label }))}
              onChange={(value?: string) => {
                if (!value) return;
                const current = String(form.getFieldValue('adminReply') ?? '').trim();
                form.setFieldValue('adminReply', current ? `${current}\n${value}` : value);
              }}
            />
          </Form.Item>
          <Form.Item name="adminReply" label="回复内容">
            <Input.TextArea rows={4} maxLength={500} showCount placeholder="给用户的处理说明" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(resourceTicket)}
        title={`关联资源与交付状态 · 工单 #${resourceTicket?.id ?? ''}`}
        width={860}
        footer={<Button onClick={() => setResourceTicket(null)}>关闭</Button>}
        onCancel={() => setResourceTicket(null)}
      >
        {resourceLoading ? <div style={{ padding: 40, textAlign: 'center' }}><Spin /></div> : null}
        {resourceError ? <Alert type="error" showIcon message={resourceError} /> : null}
        {resourceDetail ? (
          <div style={{ display: 'grid', gap: 16 }}>
            <Descriptions title="工单提出者" bordered size="small" column={2} items={[
              { key: 'name', label: '用户', children: resourceDetail.user?.name || '—' },
              { key: 'email', label: '邮箱', children: resourceDetail.user?.email || '—' },
              { key: 'ticket', label: '工单主题', children: resourceTicket?.subject || '—' },
              { key: 'purchased', label: '该资源购买状态', children: resourceDetail.purchased ? <Tag color="green">已购买</Tag> : <Tag color="red">未购买 / 已退款</Tag> },
            ]} />

            <Descriptions title="关联订单" bordered size="small" column={2} items={[
              { key: 'orderNo', label: '订单号', children: resourceDetail.order?.orderNo ? <Typography.Text copyable>{resourceDetail.order.orderNo}</Typography.Text> : '—' },
              { key: 'orderStatus', label: '订单状态', children: resourceDetail.order ? <Tag color={resourceDetail.order.status === 'Paid' ? 'green' : resourceDetail.order.status === 'Refunded' ? 'red' : 'gold'}>{resourceDetail.order.status}</Tag> : '—' },
              { key: 'orderTitle', label: '订单标题', children: resourceDetail.order?.title || '—' },
              { key: 'orderPaidAt', label: '支付时间', children: resourceDetail.order?.paidAt ? new Date(resourceDetail.order.paidAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
              { key: 'orderAmount', label: '实付金额', children: resourceDetail.order ? `${Number(resourceDetail.order.payableAmount).toFixed(2)} 星币` : '—' },
              { key: 'lastPaidAt', label: '该资源最近支付', children: resourceDetail.lastPaidAt ? new Date(resourceDetail.lastPaidAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
            ]} />

            {resourceDetail.resource ? (
              <div style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
                  {resourceDetail.resource.coverImage ? (
                    <img src={resourceDetail.resource.coverImage} alt="" style={{ width: 132, height: 96, objectFit: 'cover', borderRadius: 10, background: '#f5f5f5', flex: '0 0 auto' }} />
                  ) : (
                    <div style={{ width: 132, height: 96, borderRadius: 10, background: '#f5f5f5', display: 'grid', placeItems: 'center', color: '#aaa', flex: '0 0 auto' }}>暂无封面</div>
                  )}
                  <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                    <Typography.Title level={4} style={{ margin: 0 }}>{resourceDetail.resource.title}</Typography.Title>
                    <Space wrap size={6}>
                      <Tag>{resourceDetail.resource.categoryName || '未分类'}</Tag>
                      {resourceDetail.resource.isActive ? <Tag color="green">在售</Tag> : <Tag color="red">已下架</Tag>}
                    </Space>
                    <Typography.Text type="secondary" copyable={{ text: resourceDetail.resource.slug }}>{resourceDetail.resource.slug}</Typography.Text>
                    {resourceDetail.resource.summary ? <Typography.Paragraph style={{ margin: 0 }}>{resourceDetail.resource.summary}</Typography.Paragraph> : null}
                  </div>
                </div>
                <Descriptions bordered size="small" column={2} items={[
                  { key: 'price', label: '售价', children: `${Number(resourceDetail.resource.price).toFixed(2)} 星币` },
                  { key: 'member', label: '会员价下限', children: Number(resourceDetail.resource.memberPrice) > 0 ? `${Number(resourceDetail.resource.memberPrice).toFixed(2)} 星币` : '未设置' },
                  { key: 'sales', label: '已售', children: resourceDetail.resource.sales },
                  { key: 'inventory', label: '可售库存', children: resourceDetail.resource.inventoryAvailable },
                  { key: 'tags', label: '标签', span: 2, children: resourceDetail.resource.tags ? resourceDetail.resource.tags.split(',').filter(Boolean).map((tag) => <Tag key={tag}>{tag}</Tag>) : '—' },
                ]} />
              </div>
            ) : <Alert type="warning" showIcon message={resourceDetail.message || '该工单未关联资源'} />}

            <Descriptions title="该用户交付状态" bordered size="small" column={2} items={[
              { key: 'deliveryStatus', label: '交付状态', children: resourceDetail.delivery ? <Tag color={resourceDetail.delivery.status === 'active' ? 'green' : 'gold'}>{resourceDetail.delivery.status}</Tag> : resourceDetail.purchased ? <Tag color="red">未生成交付凭证</Tag> : '—' },
              { key: 'remaining', label: '剩余查看次数', children: resourceDetail.delivery?.remainingOpenCount ?? '—' },
              { key: 'deliveryExpires', label: '交付有效期至', children: resourceDetail.delivery?.expiresAt ? new Date(resourceDetail.delivery.expiresAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
              { key: 'lastOpened', label: '最近打开', children: resourceDetail.delivery?.lastOpenedAt ? new Date(resourceDetail.delivery.lastOpenedAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
              { key: 'reissue', label: '补发次数', children: resourceDetail.delivery?.reissueCount ?? 0 },
              { key: 'grace', label: '免扣期内', children: resourceDetail.delivery?.graceUntil && new Date(resourceDetail.delivery.graceUntil) > new Date() ? '是' : '否' },
            ]} />
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
