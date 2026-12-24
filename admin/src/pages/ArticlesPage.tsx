import { Alert, App, Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import type { AdminArticle, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';
import { MediaAssetPicker } from '../components/MediaAssetPicker';

type ArticleForm = {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string;
  type: 'Guide' | 'Announcement';
  isPinned: boolean;
  resourceIds: string;
};

const emptyForm: ArticleForm = { title: '', slug: '', excerpt: '', content: '', coverImage: '', type: 'Guide', isPinned: false, resourceIds: '' };

export function ArticlesPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminArticle | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [type, setType] = useState<string | undefined>();
  const [status, setStatus] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<ArticleForm>();

  const query = useQuery({
    queryKey: ['admin-articles', page, pageSize, search, type, status],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (type) params.set('type', type);
      if (status) params.set('status', status);
      return apiRequest<PagedResult<AdminArticle>>(`/admin/articles?${params.toString()}`);
    },
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-articles'] });
  const save = useMutation({
    mutationFn: async (input: ArticleForm & { id?: number }) => apiRequest(input.id ? `/admin/articles/${input.id}` : '/admin/articles', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success(editing ? '文章已更新' : '文章已创建'); close(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/articles/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('文章已删除'); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const publish = useMutation({
    mutationFn: async ({ id, currentlyPublished }: { id: number; currentlyPublished: boolean }) =>
      apiRequest(`/admin/articles/${id}/${currentlyPublished ? 'unpublish' : 'publish'}`, { method: 'POST' }),
    onSuccess: async (_data, variables) => {
      message.success(variables.currentlyPublished ? '文章已转为草稿' : '文章已发布');
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  function close() { setEditing(null); setCreating(false); form.resetFields(); }
  function open(item?: AdminArticle) {
    if (item) { setEditing(item); setCreating(false); form.setFieldsValue({ title: item.title, slug: item.slug, excerpt: item.excerpt ?? '', content: item.content ?? '', coverImage: item.coverImage ?? '', type: item.type === 'Announcement' ? 'Announcement' : 'Guide', isPinned: Boolean(item.isPinned), resourceIds: (item.resourceIds ?? []).join(',') }); }
    else { setEditing(null); setCreating(true); form.setFieldsValue(emptyForm); }
  }

  const columns: ColumnsType<AdminArticle> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '标题', dataIndex: 'title', render: (value: string, item) => <Link to={`/articles/${item.slug}`} target="_blank"><Typography.Text strong>{value}</Typography.Text></Link> },
    { title: 'URL 标识', dataIndex: 'slug', width: 220, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '类型', dataIndex: 'type', width: 90, render: (value?: string) => <Tag color={value === 'Announcement' ? 'orange' : 'blue'}>{value === 'Announcement' ? '公告' : '指南'}</Tag> },
    { title: '状态', dataIndex: 'status', width: 90, render: (value?: string) => value === 'Draft' ? <Tag color="orange">草稿</Tag> : value === 'Review' ? <Tag color="blue">待审</Tag> : <Tag color="green">已发布</Tag> },
    { title: '创建时间', dataIndex: 'createdAt', width: 170, render: (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    { title: '操作', width: 220, render: (_, item) => { const isPublished = item.status === 'Published'; return <Space size={4}><Button size="small" onClick={() => open(item)}>编辑</Button><Button size="small" type={isPublished ? 'default' : 'primary'} loading={publish.isPending} onClick={() => publish.mutate({ id: item.id, currentlyPublished: isPublished })}>{isPublished ? '转草稿' : '发布'}</Button><Popconfirm title="确认删除该文章？" onConfirm={() => remove.mutate(item.id)}><Button size="small" danger loading={remove.isPending}>删除</Button></Popconfirm></Space>; } },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>文章管理</h1><p>维护教程、公告与更新日志；可绑定相关资源。</p></div><Button type="primary" onClick={() => open()}>新建文章</Button></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索标题或 URL 标识" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 240 }} /><Select allowClear placeholder="全部类型" style={{ width: 130 }} value={type} onChange={(value) => { setType(value); setPage(1); }} options={[{ value: 'Guide', label: '指南' }, { value: 'Announcement', label: '公告' }]} /><Select allowClear placeholder="全部状态" style={{ width: 130 }} value={status} onChange={(value) => { setStatus(value); setPage(1); }} options={[{ value: 'Draft', label: '草稿' }, { value: 'Published', label: '已发布' }]} /><Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text></Space></div>
        <Table<AdminArticle> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 950 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal open={Boolean(editing) || creating} title={editing ? `编辑文章 #${editing.id}` : '新建文章'} width={720} okText={editing ? '保存' : '创建'} cancelText="取消" confirmLoading={save.isPending} onCancel={() => { if (!save.isPending) close(); }} onOk={() => form.submit()}>
        <Form<ArticleForm> form={form} layout="vertical" onFinish={(values) => save.mutate({ ...values, id: editing?.id })}>
          <Space.Compact block><Form.Item name="title" label="标题" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="slug" label="URL 标识" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Form.Item name="excerpt" label="摘要"><Input /></Form.Item>
          <Form.Item name="content" label="正文" rules={[{ required: true }]}><Input.TextArea rows={8} /></Form.Item>
          <Form.Item name="coverImage" label="封面 URL"><MediaAssetPicker purpose="article" /></Form.Item>
          <Space.Compact block><Form.Item name="type" label="类型" style={{ flex: 1 }}><Select options={[{ value: 'Guide', label: '指南' }, { value: 'Announcement', label: '公告' }]} /></Form.Item><Form.Item name="resourceIds" label="绑定资源 ID（逗号分隔）" style={{ flex: 2, marginLeft: 12 }}><Input placeholder="例如 1,2,3" /></Form.Item><Form.Item name="isPinned" label="置顶" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item></Space.Compact>
        </Form>
      </Modal>
    </section>
  );
}
