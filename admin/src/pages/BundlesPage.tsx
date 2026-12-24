import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminBundle, AdminResourceOption, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';
import { MediaAssetPicker } from '../components/MediaAssetPicker';
import { HomeCarouselOrderEditor } from '../components/HomeCarouselOrderEditor';

type BundleForm = {
  title: string;
  slug: string;
  summary: string;
  description: string;
  coverImage: string;
  badge: string;
  ctaText: string;
  price: number;
  memberPrice: number;
  sortOrder: number;
  carouselSortOrder: number;
  isFeatured: boolean;
  isActive: boolean;
  resourceIds: number[];
};

const emptyBundle: BundleForm = {
  title: '', slug: '', summary: '', description: '', coverImage: '', badge: '组合包', ctaText: '立即购买',
  price: 0, memberPrice: 0, sortOrder: 0, carouselSortOrder: 0, isFeatured: false, isActive: true, resourceIds: [],
};

export function BundlesPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminBundle | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [carouselBundle, setCarouselBundle] = useState<AdminBundle | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<BundleForm>();

  const bundlesQuery = useQuery({
    queryKey: ['admin-bundles', page, pageSize, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PagedResult<AdminBundle>>(`/admin/bundles?${params.toString()}`);
    },
  });
  const resourcesQuery = useQuery({
    queryKey: ['admin-resources'],
    queryFn: () => apiRequest<AdminResourceOption[]>('/admin/resources/options'),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-bundles'] });

  const create = useMutation({
    mutationFn: async (input: BundleForm) => apiRequest('/admin/bundles', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success('组合包已创建'); closeModal(); await invalidate(); await queryClient.invalidateQueries({ queryKey: ['admin-home-carousel'] }); },
    onError: (error: Error) => message.error(error.message),
  });
  const update = useMutation({
    mutationFn: async (input: BundleForm & { id: number }) =>
      apiRequest(`/admin/bundles/${input.id}`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success('组合包已更新'); closeModal(); await invalidate(); await queryClient.invalidateQueries({ queryKey: ['admin-home-carousel'] }); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/bundles/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('组合包已删除'); await invalidate(); await queryClient.invalidateQueries({ queryKey: ['admin-home-carousel'] }); },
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
    form.setFieldsValue(emptyBundle);
  }

  function openEditor(bundle: AdminBundle) {
    setIsCreating(false);
    setEditing(bundle);
    form.setFieldsValue({
      title: bundle.title,
      slug: bundle.slug,
      summary: bundle.summary ?? '',
      description: bundle.description ?? '',
      coverImage: bundle.coverImage ?? '',
      badge: bundle.badge ?? '',
      ctaText: bundle.ctaText ?? '立即购买',
      price: bundle.price,
      memberPrice: bundle.memberPrice,
      sortOrder: bundle.sortOrder ?? 0,
      carouselSortOrder: bundle.carouselSortOrder ?? 0,
      isFeatured: Boolean(bundle.isFeatured),
      isActive: bundle.isActive !== false,
      resourceIds: bundle.resourceIds ?? [],
    });
  }

  const columns: ColumnsType<AdminBundle> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '名称', dataIndex: 'title', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: 'URL 标识', dataIndex: 'slug', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '价格', dataIndex: 'price', width: 100, align: 'right', render: (value: number) => Number(value).toFixed(2) },
    { title: '会员价下限', dataIndex: 'memberPrice', width: 110, align: 'right', render: (value: number) => Number(value) > 0 ? Number(value).toFixed(2) : '未设置' },
    { title: '资源数', dataIndex: 'includedResourceCount', width: 90, align: 'right', render: (value?: number) => value ?? 0 },
    { title: '轮播推荐', dataIndex: 'isFeatured', width: 100, render: (value?: boolean) => value ? <Tag color="gold">轮播推荐</Tag> : '—' },
    { title: '状态', dataIndex: 'isActive', width: 80, render: (value?: boolean) => value === false ? <Tag color="red">已下架</Tag> : <Tag color="green">在售</Tag> },
    {
      title: '操作', width: 240,
      render: (_, bundle) => (
        <Space size={4}>
          <Button size="small" onClick={() => openEditor(bundle)}>编辑</Button>
          <Button size="small" onClick={() => setCarouselBundle(bundle)}>轮播排序</Button>
          <Popconfirm title="确认删除该组合包？" onConfirm={() => remove.mutate(bundle.id)}>
            <Button size="small" danger loading={remove.isPending}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const resourceOptions = (resourcesQuery.data ?? []).map((resource) => ({
    value: resource.id,
    label: `${resource.title} (#${resource.id})`,
  }));

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>组合包管理</h1><p>把多个资源组合销售；价格、会员价和上下架变更会写审计日志。</p></div>
        <Button type="primary" onClick={openCreator}>新建组合包</Button>
      </div>
      {bundlesQuery.error ? <Alert type="error" showIcon message={bundlesQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space wrap>
            <Input.Search allowClear placeholder="搜索组合包名称或 URL 标识" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 260 }} />
            <Typography.Text type="secondary">共 {bundlesQuery.data?.total ?? 0} 个</Typography.Text>
          </Space>
        </div>
        <Table<AdminBundle>
          rowKey="id"
          loading={bundlesQuery.isLoading}
          columns={columns}
          dataSource={bundlesQuery.data?.items ?? []}
          pagination={false}
        />
        <ServerPager page={page} pageSize={pageSize} total={bundlesQuery.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal
        open={Boolean(editing) || isCreating}
        title={isCreating ? '新建组合包' : `编辑组合包 #${editing?.id ?? ''}`}
        width={720}
        okText={isCreating ? '创建' : '保存'}
        cancelText="取消"
        confirmLoading={create.isPending || update.isPending}
        onCancel={() => { if (!create.isPending && !update.isPending) closeModal(); }}
        onOk={() => form.submit()}
      >
        <Form<BundleForm> form={form} layout="vertical" onFinish={(values) => {
          if (editing) update.mutate({ ...values, id: editing.id });
          else if (isCreating) create.mutate(values);
        }}>
          <Space.Compact block>
            <Form.Item name="title" label="名称" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item>
            <Form.Item
              name="slug"
              label="URL 标识（可选）"
              extra="不是资源 ID；留空会自动生成 xxxx-xxxx-xxxx-xxxx 并自动去重，手动填写时会检查重复。"
              style={{ flex: 1, marginLeft: 12 }}
            ><Input placeholder="留空自动生成" /></Form.Item>
          </Space.Compact>
          <Form.Item name="summary" label="摘要"><Input /></Form.Item>
          <Form.Item name="description" label="描述"><Input.TextArea rows={3} /></Form.Item>
          <Form.Item name="resourceIds" label="包含资源" rules={[{ required: true, message: '请选择至少一个资源' }]}>
            <Select mode="multiple" showSearch optionFilterProp="label" options={resourceOptions} placeholder="选择资源" />
          </Form.Item>
          <Space.Compact block>
            <Form.Item name="price" label="价格" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber min={0} precision={2} style={{ width: '100%' }} /></Form.Item>
            <Form.Item
              name="memberPrice"
              label="会员价下限（可选）"
              extra="留空或 0 表示不设置；实际会员价 = max(会员折扣计算价, 该下限)"
              style={{ flex: 1, marginLeft: 12 }}
            ><InputNumber min={0} precision={2} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="sortOrder" label="列表排序" style={{ flex: 1, marginLeft: 12 }}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="carouselSortOrder" label="轮播排序" style={{ flex: 1, marginLeft: 12 }}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
          </Space.Compact>
          <Form.Item name="coverImage" label="封面图"><MediaAssetPicker purpose="banner" /></Form.Item>
          <Space.Compact block>
            <Form.Item name="badge" label="角标" style={{ flex: 1 }}><Input /></Form.Item>
            <Form.Item name="ctaText" label="按钮文案" style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item>
          </Space.Compact>
          <Space size={24}>
            <Form.Item name="isFeatured" label="加入轮播图推荐" valuePropName="checked" extra="开启后会进入首页编辑精选轮播，可在列表点击“轮播排序”调整位置。"><Switch /></Form.Item>
            <Form.Item name="isActive" label="上架" valuePropName="checked"><Switch /></Form.Item>
          </Space>
        </Form>
      </Modal>

      <Modal
        open={Boolean(carouselBundle)}
        title={carouselBundle ? `调整轮播排序 · ${carouselBundle.title}` : '调整轮播排序'}
        width={820}
        footer={<Button onClick={() => setCarouselBundle(null)}>关闭</Button>}
        onCancel={() => setCarouselBundle(null)}
      >
        {carouselBundle ? (
          <HomeCarouselOrderEditor
            currentType="bundle"
            currentId={carouselBundle.id}
            onCurrentOrderChange={(order) => {
              setCarouselBundle((current) => current ? { ...current, carouselSortOrder: order } : current);
              if (editing?.id === carouselBundle.id) form.setFieldValue('carouselSortOrder', order);
            }}
          />
        ) : null}
      </Modal>
    </section>
  );
}
