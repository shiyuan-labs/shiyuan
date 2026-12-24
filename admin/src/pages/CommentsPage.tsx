import { Alert, App, Button, Card, Descriptions, Form, Grid, Input, Modal, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminComment, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type ActionForm = { reason: string };
type CommentAction = { comment: AdminComment; mode: 'hide' | 'reject' } | null;

const moderationLabels: Record<string, { label: string; color: string }> = {
  Approved: { label: '已通过', color: 'green' },
  PendingReview: { label: '待审核', color: 'gold' },
  Rejected: { label: '已驳回', color: 'red' },
};

export function CommentsPage() {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [rating, setRating] = useState<number | undefined>();
  const [hidden, setHidden] = useState<boolean | undefined>();
  const [moderationStatus, setModerationStatus] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [action, setAction] = useState<CommentAction>(null);
  const [resourceSnapshot, setResourceSnapshot] = useState<AdminComment | null>(null);
  const [form] = Form.useForm<ActionForm>();

  const query = useQuery({
    queryKey: ['admin-comments', page, pageSize, search, rating, hidden, moderationStatus],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (rating !== undefined) params.set('rating', String(rating));
      if (hidden !== undefined) params.set('hidden', String(hidden));
      if (moderationStatus) params.set('status', moderationStatus);
      return apiRequest<PagedResult<AdminComment>>(`/admin/comments?${params.toString()}`);
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin-comments'] });

  const setVisibility = useMutation({
    mutationFn: async (input: { id: number; hidden: boolean; reason?: string }) =>
      apiRequest(`/admin/comments/${input.id}/visibility`, {
        method: 'PUT',
        body: JSON.stringify({ hidden: input.hidden, reason: input.reason ?? '' }),
      }),
    onSuccess: async (_, input) => {
      message.success(input.hidden ? '评论已隐藏' : '评论已恢复展示');
      setAction(null);
      form.resetFields();
      await refresh();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const moderate = useMutation({
    mutationFn: async (input: { id: number; status: 'Approved' | 'Rejected'; reason?: string }) =>
      apiRequest(`/admin/comments/${input.id}/moderation`, {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    onSuccess: async (_, input) => {
      message.success(input.status === 'Approved' ? '评论已通过审核' : '评论已驳回，违规警告已发送');
      setAction(null);
      form.resetFields();
      await refresh();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/comments/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      message.success('评论已删除');
      await refresh();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const columns: ColumnsType<AdminComment> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    {
      title: '资源',
      width: 200,
      render: (_, comment) => (
        <Button
          type="link"
          size="small"
          style={{ height: 'auto', padding: 0, whiteSpace: 'normal', textAlign: 'left' }}
          onClick={() => setResourceSnapshot(comment)}
        >
          {comment.resourceTitle || comment.slug}
        </Button>
      ),
    },
    {
      title: '用户',
      width: 170,
      render: (_, comment) => (
        <div>
          <div>{comment.userName || '—'}</div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{comment.userEmail}</Typography.Text>
        </div>
      ),
    },
    { title: '评分', dataIndex: 'rating', width: 90, render: (value?: number | null) => value ? <Tag color="gold">{value} 星</Tag> : '—' },
    {
      title: '内容',
      width: 300,
      render: (_, comment) => (
        <div>
          <div>{comment.content}</div>
          {comment.followUpContent ? (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>追评：{comment.followUpContent}</Typography.Text>
          ) : null}
          {comment.moderationReason ? (
            <Typography.Text type="danger" style={{ fontSize: 12 }}>审核说明：{comment.moderationReason}</Typography.Text>
          ) : null}
        </div>
      ),
    },
    {
      title: '审核',
      dataIndex: 'moderationStatus',
      width: 110,
      render: (value?: string) => {
        const item = moderationLabels[value ?? 'Approved'] ?? { label: value ?? '—', color: 'default' };
        return <Tag color={item.color}>{item.label}</Tag>;
      },
    },
    {
      title: '展示',
      dataIndex: 'isHidden',
      width: 100,
      render: (value: boolean) => value ? <Tag color="red">已隐藏</Tag> : <Tag color="green">可见</Tag>,
    },
    { title: '时间', dataIndex: 'createdAt', width: 170, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
    {
      title: '操作',
      width: 260,
      fixed: 'right',
      render: (_, comment) => (
        <Space size={4} wrap>
          {comment.moderationStatus !== 'Approved' ? (
            <Button size="small" type="primary" loading={moderate.isPending} onClick={() => moderate.mutate({ id: comment.id, status: 'Approved' })}>通过</Button>
          ) : null}
          {comment.moderationStatus !== 'Rejected' ? (
            <Button size="small" danger onClick={() => { setAction({ comment, mode: 'reject' }); form.resetFields(); }}>违规驳回</Button>
          ) : null}
          {comment.moderationStatus === 'Approved' ? (
            comment.isHidden ? (
              <Button size="small" onClick={() => setVisibility.mutate({ id: comment.id, hidden: false })}>恢复</Button>
            ) : (
              <Button size="small" onClick={() => { setAction({ comment, mode: 'hide' }); form.resetFields(); }}>隐藏</Button>
            )
          ) : null}
          <Popconfirm title="确认永久删除这条评论？" okText="删除" cancelText="取消" onConfirm={() => remove.mutate(comment.id)}>
            <Button size="small" type="link" danger>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const isReject = action?.mode === 'reject';

  return (
    <section>
      <div className="admin-page-head"><div><h1>评论治理</h1><p>新评论先经过系统初审；疑似违规会进入待审核，人工驳回会记录违规并发送警告。三次违规自动封禁账号。</p></div></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索评论、资源或用户" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 280 }} />
            <Select allowClear placeholder="全部评分" style={{ width: 120 }} value={rating} onChange={(value) => { setRating(value); setPage(1); }} options={[1, 2, 3, 4, 5].map((value) => ({ value, label: `${value} 星` }))} />
            <Select allowClear placeholder="全部审核状态" style={{ width: 140 }} value={moderationStatus} onChange={(value) => { setModerationStatus(value); setPage(1); }} options={Object.entries(moderationLabels).map(([value, item]) => ({ value, label: item.label }))} />
            <Select allowClear placeholder="全部展示状态" style={{ width: 140 }} value={hidden} onChange={(value) => { setHidden(value); setPage(1); }} options={[{ value: false, label: '可见' }, { value: true, label: '已隐藏' }]} />
            <Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text>
          </Space>
        </div>
        {isMobile ? (
          <div className="admin-mobile-records" aria-label="评论列表">
            {(query.data?.items ?? []).map((comment) => {
              const moderation = moderationLabels[comment.moderationStatus ?? 'Approved'] ?? { label: comment.moderationStatus ?? '—', color: 'default' };
              return (
                <Card key={comment.id} size="small" className="admin-mobile-record" loading={query.isLoading}>
                  <div className="admin-mobile-record__head">
                    <Typography.Text type="secondary">#{comment.id} · {comment.userName || '—'}</Typography.Text>
                    <Space size={4}>
                      <Tag color={moderation.color}>{moderation.label}</Tag>
                      {comment.isHidden ? <Tag color="red">已隐藏</Tag> : <Tag color="green">可见</Tag>}
                    </Space>
                  </div>
                  <Typography.Text type="secondary" className="admin-mobile-record__mono">{comment.userEmail}</Typography.Text>
                  <Button type="link" size="small" className="admin-mobile-record__title" style={{ height: 'auto', padding: 0, textAlign: 'left', whiteSpace: 'normal' }} onClick={() => setResourceSnapshot(comment)}>{comment.resourceTitle || comment.slug}</Button>
                  <p className="admin-mobile-record__content">{comment.content}</p>
                  {comment.followUpContent ? <p className="admin-mobile-record__content">追评：{comment.followUpContent}</p> : null}
                  {comment.moderationReason ? <Typography.Text type="danger" style={{ fontSize: 12 }}>审核说明：{comment.moderationReason}</Typography.Text> : null}
                  <Space wrap>
                    {comment.moderationStatus !== 'Approved' ? (
                      <Button size="small" type="primary" loading={moderate.isPending} onClick={() => moderate.mutate({ id: comment.id, status: 'Approved' })}>通过</Button>
                    ) : null}
                    {comment.moderationStatus !== 'Rejected' ? (
                      <Button size="small" danger onClick={() => { setAction({ comment, mode: 'reject' }); form.resetFields(); }}>违规驳回</Button>
                    ) : null}
                    {comment.moderationStatus === 'Approved' ? (
                      comment.isHidden ? <Button size="small" onClick={() => setVisibility.mutate({ id: comment.id, hidden: false })}>恢复</Button> : <Button size="small" onClick={() => { setAction({ comment, mode: 'hide' }); form.resetFields(); }}>隐藏</Button>
                    ) : null}
                    <Popconfirm title="确认永久删除这条评论？" okText="删除" cancelText="取消" onConfirm={() => remove.mutate(comment.id)}>
                      <Button size="small" type="link" danger>删除</Button>
                    </Popconfirm>
                  </Space>
                </Card>
              );
            })}
            {!query.isLoading && (query.data?.items.length ?? 0) === 0 ? <Typography.Text type="secondary">没有匹配的评论</Typography.Text> : null}
          </div>
        ) : (
          <Table<AdminComment> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1500 }} />
        )}
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal
        open={Boolean(action)}
        title={isReject ? `违规驳回评论 #${action?.comment.id ?? ''}` : `隐藏评论 #${action?.comment.id ?? ''}`}
        okText={isReject ? '确认违规并警告' : '确认隐藏'}
        cancelText="取消"
        okButtonProps={isReject ? { danger: true } : undefined}
        confirmLoading={moderate.isPending || setVisibility.isPending}
        onCancel={() => { if (!moderate.isPending && !setVisibility.isPending) { setAction(null); form.resetFields(); } }}
        onOk={() => form.submit()}
      >
        <p style={{ color: '#6c6c66', lineHeight: 1.7 }}>{action?.comment.content}</p>
        {isReject ? <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="驳回后会向用户发送违规警告；累计三次将自动封禁账号。" /> : null}
        <Form<ActionForm> form={form} layout="vertical" onFinish={(values) => {
          if (!action) return;
          if (isReject) moderate.mutate({ id: action.comment.id, status: 'Rejected', reason: values.reason });
          else setVisibility.mutate({ id: action.comment.id, hidden: true, reason: values.reason });
        }}>
          <Form.Item name="reason" label={isReject ? '违规原因' : '隐藏原因'} rules={[{ required: true, message: '请填写原因' }]}>
            <Input.TextArea rows={3} maxLength={200} showCount placeholder={isReject ? '例如：包含广告、辱骂、色情或违法内容' : '例如：暂时隐藏等待补充说明'} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(resourceSnapshot)}
        title={`资源快照${resourceSnapshot ? ` · #${resourceSnapshot.resourceItemId}` : ''}`}
        width={780}
        footer={<Button onClick={() => setResourceSnapshot(null)}>关闭</Button>}
        onCancel={() => setResourceSnapshot(null)}
      >
        {resourceSnapshot ? (
          <div style={{ display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
              {resourceSnapshot.resourceCoverImage ? (
                <img
                  src={resourceSnapshot.resourceCoverImage}
                  alt=""
                  style={{ width: 132, height: 96, objectFit: 'cover', borderRadius: 10, background: '#f5f5f5', flex: '0 0 auto' }}
                />
              ) : (
                <div style={{ width: 132, height: 96, borderRadius: 10, background: '#f5f5f5', display: 'grid', placeItems: 'center', color: '#aaa', flex: '0 0 auto' }}>暂无封面</div>
              )}
              <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                <Typography.Title level={4} style={{ margin: 0 }}>{resourceSnapshot.resourceTitle || resourceSnapshot.slug}</Typography.Title>
                <Space wrap size={6}>
                  <Tag>{resourceSnapshot.resourceCategoryName || '未分类'}</Tag>
                  {resourceSnapshot.resourceIsActive === false ? <Tag color="red">已下架</Tag> : <Tag color="green">在售</Tag>}
                  {resourceSnapshot.resourceVipIncluded ? <Tag color="gold">终身 VIP 免费</Tag> : null}
                </Space>
                <Typography.Text type="secondary" copyable={{ text: resourceSnapshot.slug }}>
                  {resourceSnapshot.slug}
                </Typography.Text>
                {resourceSnapshot.resourceSummary ? <Typography.Paragraph style={{ margin: 0 }}>{resourceSnapshot.resourceSummary}</Typography.Paragraph> : null}
              </div>
            </div>
            <Descriptions bordered size="small" column={2} items={[
              { key: 'price', label: '售价', children: `${Number(resourceSnapshot.resourcePrice ?? 0).toFixed(2)} 星币` },
              { key: 'member', label: '会员价下限', children: Number(resourceSnapshot.resourceMemberPrice ?? 0) > 0 ? `${Number(resourceSnapshot.resourceMemberPrice).toFixed(2)} 星币` : '未设置' },
              { key: 'sales', label: '已售', children: resourceSnapshot.resourceSales ?? 0 },
              { key: 'inventory', label: '可售库存', children: Math.max(0, Number(resourceSnapshot.resourceInventoryCapacity ?? 0) - Number(resourceSnapshot.resourceSales ?? 0)) },
              { key: 'category', label: '分类', children: resourceSnapshot.resourceCategoryName || '—' },
              { key: 'created', label: '创建时间', children: resourceSnapshot.resourceCreatedAt ? new Date(resourceSnapshot.resourceCreatedAt).toLocaleString('zh-CN', { hour12: false }) : '—' },
              { key: 'tags', label: '标签', span: 2, children: resourceSnapshot.resourceTags ? resourceSnapshot.resourceTags.split(',').filter(Boolean).map((tag) => <Tag key={tag}>{tag}</Tag>) : '—' },
            ]} />
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
