import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminBanner, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';
import { MediaAssetPicker } from '../components/MediaAssetPicker';
import { LinkPicker } from '../components/LinkPicker';
import { HomeCarouselOrderEditor } from '../components/HomeCarouselOrderEditor';

type BannerForm = {
  title: string;
  subtitle: string;
  imageUrl: string;
  linkUrl: string;
  linkText: string;
  badge: string;
  sortOrder: number;
  isActive: boolean;
};

const emptyForm: BannerForm = { title: '', subtitle: '', imageUrl: '', linkUrl: '', linkText: '', badge: '', sortOrder: 0, isActive: true };

export function BannersPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminBanner | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<BannerForm>();

  const query = useQuery({
    queryKey: ['admin-banners', page, pageSize, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PagedResult<AdminBanner>>(`/admin/banners?${params.toString()}`);
    },
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-banners'] });
  const save = useMutation({
    mutationFn: async (input: BannerForm & { id?: number }) => apiRequest(input.id ? `/admin/banners/${input.id}` : '/admin/banners', {
      method: input.id ? 'PUT' : 'POST', body: JSON.stringify(input),
    }),
    onSuccess: async () => { message.success(editing ? '轮播图已更新' : '轮播图已创建'); close(); await invalidate(); await queryClient.invalidateQueries({ queryKey: ['admin-home-carousel'] }); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/banners/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('轮播图已删除'); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });

  function close() { setEditing(null); setCreating(false); form.resetFields(); }
  function open(item?: AdminBanner) {
    if (item) { setEditing(item); setCreating(false); form.setFieldsValue({ ...item }); }
    else { setEditing(null); setCreating(true); form.setFieldsValue(emptyForm); }
  }

  const columns: ColumnsType<AdminBanner> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '标题', dataIndex: 'title', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: '副标题', dataIndex: 'subtitle', ellipsis: true },
    { title: '角标', dataIndex: 'badge', width: 100, render: (value?: string) => value ? <Tag>{value}</Tag> : '—' },
    { title: '排序', dataIndex: 'sortOrder', width: 80, align: 'right' },
    { title: '状态', dataIndex: 'isActive', width: 90, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    { title: '创建时间', dataIndex: 'createdAt', width: 170, render: (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' },
    { title: '操作', width: 150, render: (_, item) => <Space size={4}><Button size="small" onClick={() => open(item)}>编辑</Button><Popconfirm title="确认删除该轮播图？" onConfirm={() => remove.mutate(item.id)}><Button size="small" danger loading={remove.isPending}>删除</Button></Popconfirm></Space> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>轮播图管理</h1><p>维护首页轮播、文案与跳转链接。</p></div><Button type="primary" onClick={() => open()}>新建轮播图</Button></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索标题或副标题" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 240 }} /><Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text></Space></div>
        <Table<AdminBanner> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 900 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal width={760} open={Boolean(editing) || creating} title={editing ? `编辑轮播图 #${editing.id}` : '新建轮播图'} okText={editing ? '保存' : '创建'} cancelText="取消" confirmLoading={save.isPending} onCancel={() => { if (!save.isPending) close(); }} onOk={() => form.submit()}>
        <Form<BannerForm> form={form} layout="vertical" onFinish={(values) => save.mutate({ ...values, id: editing?.id })}>
          <Form.Item name="title" label="标题" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="subtitle" label="副标题"><Input /></Form.Item>
          <Form.Item name="imageUrl" label="图片 URL"><MediaAssetPicker purpose="banner" /></Form.Item>
          <Space.Compact block><Form.Item name="linkUrl" label="跳转链接" style={{ flex: 2 }}><LinkPicker /></Form.Item><Form.Item name="linkText" label="按钮文案" style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Space.Compact block><Form.Item name="badge" label="角标" style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="sortOrder" label="排序" style={{ flex: 1, marginLeft: 12 }}><InputNumber style={{ width: '100%' }} /></Form.Item><Form.Item name="isActive" label="启用" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item></Space.Compact>
          <HomeCarouselOrderEditor
            currentType={editing ? 'banner' : undefined}
            currentId={editing?.id}
            onCurrentOrderChange={(order) => form.setFieldValue('sortOrder', order)}
          />
        </Form>
      </Modal>
    </section>
  );
}
