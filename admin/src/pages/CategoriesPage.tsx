import { Alert, App, Button, Card, Form, Input, Modal, Popconfirm, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminCategory, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';

type CategoryForm = {
  name: string;
  slug: string;
  description: string;
  icon: string;
  accentColor: string;
};

export function CategoriesPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminCategory | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<CategoryForm>();

  const categoriesQuery = useQuery({
    queryKey: ['admin-categories', page, pageSize, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PagedResult<AdminCategory>>(`/admin/categories?${params.toString()}`);
    },
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
    await queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
  };

  const create = useMutation({
    mutationFn: async (input: CategoryForm) =>
      apiRequest('/admin/categories', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => {
      message.success('分类已创建');
      closeModal();
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const update = useMutation({
    mutationFn: async (input: CategoryForm & { id: number }) =>
      apiRequest(`/admin/categories/${input.id}`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: async () => {
      message.success('分类已更新');
      closeModal();
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/categories/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      message.success('分类已删除');
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  function closeModal() {
    setEditing(null);
    setIsCreating(false);
    form.resetFields();
  }

  function openCreator() {
    setEditing(null);
    setIsCreating(true);
    form.setFieldsValue({ name: '', slug: '', description: '', icon: '', accentColor: '' });
  }

  function openEditor(category: AdminCategory) {
    setIsCreating(false);
    setEditing(category);
    form.setFieldsValue({
      name: category.name,
      slug: category.slug,
      description: category.description ?? '',
      icon: category.icon ?? '',
      accentColor: category.accentColor ?? '',
    });
  }

  const columns: ColumnsType<AdminCategory> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '名称', dataIndex: 'name', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: 'URL 标识', dataIndex: 'slug', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '描述', dataIndex: 'description', ellipsis: true, render: (value?: string) => value || '—' },
    { title: '图标', dataIndex: 'icon', width: 120, render: (value?: string) => value || '—' },
    {
      title: '主色',
      dataIndex: 'accentColor',
      width: 120,
      render: (value?: string) => value
        ? <Space size={6}><span style={{ width: 14, height: 14, borderRadius: 4, background: value, display: 'inline-block', border: '1px solid #ddd' }} />{value}</Space>
        : '—',
    },
    { title: '资源数', dataIndex: 'resourceCount', width: 90, align: 'right', render: (value?: number) => value ?? 0 },
    {
      title: '操作',
      width: 150,
      render: (_, category) => (
        <Space size={4}>
          <Button size="small" onClick={() => openEditor(category)}>编辑</Button>
          <Popconfirm
            title="确认删除该分类？"
            description="分类下仍有关联资源时无法删除。"
            onConfirm={() => remove.mutate(category.id)}
          >
            <Button size="small" danger loading={remove.isPending}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>分类管理</h1><p>维护资源分类的名称、slug、图标与主色；变更会写审计日志。</p></div>
        <Button type="primary" onClick={openCreator}>新建分类</Button>
      </div>
      {categoriesQuery.error ? <Alert type="error" showIcon message={categoriesQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索名称或 URL 标识" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 240 }} />
            <Typography.Text type="secondary">共 {categoriesQuery.data?.total ?? 0} 个分类</Typography.Text>
            <Tag>资源仍关联时不可删除</Tag>
          </Space>
        </div>
        <Table<AdminCategory>
          rowKey="id"
          loading={categoriesQuery.isLoading}
          columns={columns}
          dataSource={categoriesQuery.data?.items ?? []}
          pagination={false}
        />
        <ServerPager page={page} pageSize={pageSize} total={categoriesQuery.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal
        open={Boolean(editing) || isCreating}
        title={isCreating ? '新建分类' : `编辑分类 #${editing?.id ?? ''}`}
        okText={isCreating ? '创建' : '保存'}
        cancelText="取消"
        confirmLoading={create.isPending || update.isPending}
        onCancel={() => { if (!create.isPending && !update.isPending) closeModal(); }}
        onOk={() => form.submit()}
      >
        <Form<CategoryForm> form={form} layout="vertical" onFinish={(values) => {
          if (editing) {
            update.mutate({ ...values, id: editing.id });
          } else if (isCreating) {
            create.mutate(values);
          }
        }}>
          <Space.Compact block>
            <Form.Item name="name" label="名称" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Input />
            </Form.Item>
            <Form.Item name="slug" label="URL 标识" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}>
              <Input />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="description" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Space.Compact block>
            <Form.Item name="icon" label="图标标识" style={{ flex: 1 }}>
              <Input placeholder="例如 code / server" />
            </Form.Item>
            <Form.Item name="accentColor" label="主色" style={{ flex: 1, marginLeft: 12 }}>
              <Input placeholder="#e11d2e" />
            </Form.Item>
          </Space.Compact>
        </Form>
      </Modal>
    </section>
  );
}
