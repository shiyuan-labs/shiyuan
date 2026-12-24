import { Alert, App, Button, Card, Drawer, Form, Grid, Input, Modal, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import type { AdminQuestion, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type ReplyForm = { reply: string; isPublic: boolean };

function formatDate(value?: string | null) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';
}

export function QuestionsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const [editing, setEditing] = useState<AdminQuestion | null>(null);
  const [viewing, setViewing] = useState<AdminQuestion | null>(null);
  const [search, setSearch] = useState('');
  const [isPublic, setIsPublic] = useState<boolean | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<ReplyForm>();

  const query = useQuery({
    queryKey: ['admin-questions', page, pageSize, search, isPublic],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (isPublic !== undefined) params.set('isPublic', String(isPublic));
      return apiRequest<PagedResult<AdminQuestion>>(`/admin/questions?${params.toString()}`);
    },
  });

  const reply = useMutation({
    mutationFn: async (input: ReplyForm & { id: number }) => apiRequest(`/admin/questions/${input.id}/reply`, {
      method: 'PUT',
      body: JSON.stringify({ reply: input.reply, isPublic: input.isPublic }),
    }),
    onSuccess: async (_, input) => {
      message.success('问答回复已保存');
      setEditing(null);
      setViewing((current) => current && current.id === input.id ? { ...current, reply: input.reply, isPublic: input.isPublic, repliedAt: new Date().toISOString() } : current);
      form.resetFields();
      await queryClient.invalidateQueries({ queryKey: ['admin-questions'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const setVisibility = useMutation({
    mutationFn: async (input: { id: number; isPublic: boolean }) => apiRequest(`/admin/questions/${input.id}/visibility`, {
      method: 'PUT',
      body: JSON.stringify({ isPublic: input.isPublic }),
    }),
    onSuccess: async (_, input) => {
      message.success(input.isPublic ? '问题已设为公开' : '问题已设为私密');
      setViewing((current) => current && current.id === input.id ? { ...current, isPublic: input.isPublic } : current);
      await queryClient.invalidateQueries({ queryKey: ['admin-questions'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  function openReply(item: AdminQuestion) {
    setEditing(item);
    form.setFieldsValue({ reply: item.reply ?? '', isPublic: Boolean(item.isPublic) });
  }

  const columns: ColumnsType<AdminQuestion> = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '用户', width: 160, render: (_, item) => <div><div>{item.user?.name || '—'}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.user?.email}</Typography.Text></div> },
    { title: '资源', dataIndex: 'resourceTitle', width: 160, ellipsis: true, render: (value?: string | null) => value || '—' },
    { title: '问题', dataIndex: 'content', width: 240, ellipsis: true },
    {
      title: '回复内容',
      width: 260,
      render: (_, item) => item.reply ? (
        <div>
          <Tag color="blue">已回复</Tag>
          <Typography.Text type="secondary" ellipsis style={{ display: 'block', maxWidth: 230 }}>{item.reply}</Typography.Text>
        </div>
      ) : <Tag color="gold">待回复</Tag>,
    },
    {
      title: '公开',
      dataIndex: 'isPublic',
      width: 96,
      render: (value: boolean, item) => (
        <Switch
          size="small"
          checked={value}
          loading={setVisibility.isPending}
          onChange={(checked) => setVisibility.mutate({ id: item.id, isPublic: checked })}
          aria-label={`${item.id} 号问题${value ? '公开' : '私密'}`}
        />
      ),
    },
    { title: '提问时间', dataIndex: 'createdAt', width: 170, render: formatDate },
    {
      title: '操作',
      width: 160,
      fixed: 'right',
      render: (_, item) => (
        <Space size={4}>
          <Button size="small" onClick={() => setViewing(item)}>查看详情</Button>
          <Button size="small" type="primary" ghost onClick={() => openReply(item)}>{item.reply ? '编辑回复' : '回复'}</Button>
        </Space>
      ),
    },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>问答管理</h1><p>查看完整回复详情、编辑回复并独立控制公开/私密状态。</p></div></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索问题或回复内容" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 280 }} />
            <Select allowClear placeholder="全部可见性" style={{ width: 130 }} value={isPublic} onChange={(value) => { setIsPublic(value); setPage(1); }} options={[{ value: true, label: '公开' }, { value: false, label: '私密' }]} />
            <Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text>
          </Space>
        </div>
        {isMobile ? (
          <div className="admin-mobile-records" aria-label="问答列表">
            {(query.data?.items ?? []).map((item) => (
              <Card key={item.id} size="small" className="admin-mobile-record" loading={query.isLoading}>
                <div className="admin-mobile-record__head">
                  <Typography.Text type="secondary">#{item.id} · {item.user?.name || '—'}</Typography.Text>
                  <Space size={6}>
                    <Switch size="small" checked={Boolean(item.isPublic)} loading={setVisibility.isPending} onChange={(checked) => setVisibility.mutate({ id: item.id, isPublic: checked })} aria-label={`${item.id} 号问题${item.isPublic ? '公开' : '私密'}`} />
                    {item.reply ? <Tag color="blue">已回复</Tag> : <Tag color="gold">待回复</Tag>}
                  </Space>
                </div>
                <strong className="admin-mobile-record__title">{item.content}</strong>
                {item.resourceTitle ? <Link to={`/resources?search=${encodeURIComponent(item.resourceTitle)}`} target="_blank">{item.resourceTitle}</Link> : null}
                {item.reply ? <p className="admin-mobile-record__content">回复：{item.reply}</p> : <Typography.Text type="secondary">暂无回复</Typography.Text>}
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>{formatDate(item.createdAt)}</Typography.Text>
                <Space wrap>
                  <Button size="small" onClick={() => setViewing(item)}>查看详情</Button>
                  <Button size="small" type="primary" ghost onClick={() => openReply(item)}>{item.reply ? '编辑回复' : '回复'}</Button>
                </Space>
              </Card>
            ))}
            {!query.isLoading && (query.data?.items.length ?? 0) === 0 ? <Typography.Text type="secondary">没有匹配的问答</Typography.Text> : null}
          </div>
        ) : (
          <Table<AdminQuestion> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1200 }} />
        )}
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Drawer
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={`问答详情 #${viewing?.id ?? ''}`}
        width={isMobile ? '100%' : 520}
      >
        {viewing ? (
          <div className="admin-question-detail">
            <div className="admin-question-detail__meta">
              <span>用户：{viewing.user?.name || '—'}（{viewing.user?.email || '—'}）</span>
              <span>提问时间：{formatDate(viewing.createdAt)}</span>
              <span>回复时间：{formatDate(viewing.repliedAt)}</span>
              <span>资源：{viewing.resourceTitle || '未关联资源'}</span>
            </div>
            <section>
              <h3>问题内容</h3>
              <p>{viewing.content}</p>
            </section>
            <section>
              <h3>回复详情</h3>
              {viewing.reply ? <p>{viewing.reply}</p> : <Typography.Text type="secondary">暂无回复</Typography.Text>}
            </section>
            <Space direction="vertical" style={{ width: '100%' }}>
              <Space>
                <span>公开展示</span>
                <Switch checked={Boolean(viewing.isPublic)} loading={setVisibility.isPending} onChange={(checked) => setVisibility.mutate({ id: viewing.id, isPublic: checked })} />
              </Space>
              <Button type="primary" onClick={() => { openReply(viewing); setViewing(null); }}>{viewing.reply ? '编辑回复' : '回复该问题'}</Button>
            </Space>
          </div>
        ) : null}
      </Drawer>

      <Modal
        open={Boolean(editing)}
        title={`${editing?.reply ? '编辑回复' : '回复'}问答 #${editing?.id ?? ''}`}
        okText="保存回复"
        cancelText="取消"
        confirmLoading={reply.isPending}
        onCancel={() => { if (!reply.isPending) { setEditing(null); form.resetFields(); } }}
        onOk={() => form.submit()}
      >
        <div className="admin-question-detail__question">
          <strong>{editing?.user?.name || '用户'}：</strong>
          <p>{editing?.content}</p>
        </div>
        <Form<ReplyForm> form={form} layout="vertical" onFinish={(values) => { if (editing) reply.mutate({ ...values, id: editing.id }); }}>
          <Form.Item name="reply" label="回复内容" rules={[{ required: true, whitespace: true, message: '请输入回复内容' }]}>
            <Input.TextArea rows={6} maxLength={1000} showCount />
          </Form.Item>
          <Form.Item name="isPublic" label="公开展示" valuePropName="checked"><Switch /></Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
