import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import type { AdminResourceOption, AdminTopic, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';
import { LinkPicker } from '../components/LinkPicker';

type TopicForm = {
  title: string; slug: string; summary: string; content: string; coverImage: string;
  heroTitle: string; heroSubtitle: string; badge: string; ctaText: string; ctaLink: string;
  sortOrder: number; isFeatured: boolean; isActive: boolean; resourceIds: number[];
};
const emptyForm: TopicForm = { title: '', slug: '', summary: '', content: '', coverImage: '', heroTitle: '', heroSubtitle: '', badge: '', ctaText: '', ctaLink: '', sortOrder: 0, isFeatured: false, isActive: true, resourceIds: [] };

export function TopicsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminTopic | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<TopicForm>();

  const query = useQuery({
    queryKey: ['admin-topics', page, pageSize, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PagedResult<AdminTopic>>(`/admin/topics?${params.toString()}`);
    },
  });
  const resourcesQuery = useQuery({ queryKey: ['admin-resources', 'options'], queryFn: () => apiRequest<AdminResourceOption[]>('/admin/resources/options') });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-topics'] });
  const save = useMutation({
    mutationFn: async (input: TopicForm & { id?: number }) => apiRequest(input.id ? `/admin/topics/${input.id}` : '/admin/topics', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify({ ...input, resourceIds: input.resourceIds ?? [] }) }),
    onSuccess: async () => { message.success(editing ? '专题已更新' : '专题已创建'); close(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/topics/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('专题已删除'); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });

  function close() { setEditing(null); setCreating(false); form.resetFields(); }
  function open(item?: AdminTopic) {
    if (item) { setEditing(item); setCreating(false); form.setFieldsValue({ title: item.title, slug: item.slug, summary: item.summary ?? '', content: item.content ?? '', coverImage: item.coverImage ?? '', heroTitle: item.heroTitle ?? '', heroSubtitle: item.heroSubtitle ?? '', badge: item.badge ?? '', ctaText: item.ctaText ?? '', ctaLink: item.ctaLink ?? '', sortOrder: item.sortOrder ?? 0, isFeatured: Boolean(item.isFeatured), isActive: item.isActive !== false, resourceIds: item.resourceIds ?? [] }); }
    else { setEditing(null); setCreating(true); form.setFieldsValue(emptyForm); }
  }

  const columns: ColumnsType<AdminTopic> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '标题', dataIndex: 'title', render: (value: string, item) => <Link to={`/topics/${item.slug}`} target="_blank"><Typography.Text strong>{value}</Typography.Text></Link> },
    { title: 'URL 标识', dataIndex: 'slug', width: 200, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '资源数', dataIndex: 'resourceIds', width: 90, align: 'right', render: (value?: number[]) => value?.length ?? 0 },
    { title: '推荐', dataIndex: 'isFeatured', width: 80, render: (value?: boolean) => value ? <Tag color="gold">推荐</Tag> : '—' },
    { title: '状态', dataIndex: 'isActive', width: 90, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    { title: '操作', width: 150, render: (_, item) => <Space size={4}><Button size="small" onClick={() => open(item)}>编辑</Button><Popconfirm title="确认删除该专题？" onConfirm={() => remove.mutate(item.id)}><Button size="small" danger loading={remove.isPending}>删除</Button></Popconfirm></Space> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>专题管理</h1><p>维护专题页、推荐资源与落地 CTA。</p></div><Button type="primary" onClick={() => open()}>新建专题</Button></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索标题或 URL 标识" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 240 }} /><Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text></Space></div>
        <Table<AdminTopic> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 900 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal open={Boolean(editing) || creating} title={editing ? `编辑专题 #${editing.id}` : '新建专题'} width={720} okText={editing ? '保存' : '创建'} cancelText="取消" confirmLoading={save.isPending} onCancel={() => { if (!save.isPending) close(); }} onOk={() => form.submit()}>
        <Form<TopicForm> form={form} layout="vertical" onFinish={(values) => save.mutate({ ...values, id: editing?.id })}>
          <Space.Compact block><Form.Item name="title" label="标题" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="slug" label="URL 标识" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Form.Item name="summary" label="摘要"><Input /></Form.Item>
          <Form.Item name="content" label="正文"><Input.TextArea rows={5} /></Form.Item>
          <Form.Item name="coverImage" label="封面 URL"><Input /></Form.Item>
          <Space.Compact block><Form.Item name="heroTitle" label="Hero 标题" style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="heroSubtitle" label="Hero 副标题" style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Space.Compact block><Form.Item name="badge" label="角标" style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="ctaText" label="CTA 文案" style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item><Form.Item name="ctaLink" label="CTA 链接" style={{ flex: 1, marginLeft: 12 }}><LinkPicker allowExternal={false} /></Form.Item></Space.Compact>
          <Form.Item name="resourceIds" label="关联资源"><Select mode="multiple" showSearch optionFilterProp="label" options={(resourcesQuery.data ?? []).map((resource) => ({ value: resource.id, label: `${resource.title} (#${resource.id})` }))} /></Form.Item>
          <Space.Compact block><Form.Item name="sortOrder" label="排序" style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} /></Form.Item><Form.Item name="isFeatured" label="推荐" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item><Form.Item name="isActive" label="启用" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item></Space.Compact>
        </Form>
      </Modal>
    </section>
  );
}
