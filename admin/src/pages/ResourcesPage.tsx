import { Alert, App, Button, Card, Checkbox, DatePicker, Divider, Form, Grid, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Tooltip, Typography } from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiDownload, apiForm, apiRequest } from '../api/client';
import type { AdminCategory, AdminResource, AdminResourcePage, PagedResult } from '../api/types';
import { MediaAssetPicker } from '../components/MediaAssetPicker';
import { ServerPager } from '../components/ServerPager';

type ResourceForm = {
  title: string;
  slug: string;
  summary: string;
  description: string;
  coverImage: string;
  categoryId: number;
  price: number;
  memberPrice: number;
  isFeatured: boolean;
  vipIncluded: boolean;
  demoUrl: string;
  panUrl: string;
  extractionCode: string;
  tags: string;
  version: string;
  fileList: string;
  compatibility: string;
  changelog: string;
  previewImages: string;
  inventoryCapacity: number;
  deliveryExpireDays: number;
  deliveryMaxOpenCount: number;
  deliveryWatermarkText: string;
  publishedAt: Dayjs | null;
  seoTitle: string;
  seoDescription: string;
  focusKeyword: string;
  faqItems: { question: string; answer: string }[];
};

type ResourcePayload = Omit<ResourceForm, 'publishedAt'> & { publishedAt: string | null };
const RESOURCE_SORT_OPTIONS = [
  { value: 'createdAt', label: '创建时间' },
  { value: 'updatedAt', label: '更新时间' },
  { value: 'publishedAt', label: '上架时间' },
  { value: 'sales', label: '销量' },
  { value: 'views', label: '浏览量' },
  { value: 'price', label: '价格' },
  { value: 'memberPrice', label: '会员价' },
  { value: 'inventory', label: '可售库存' },
  { value: 'title', label: '名称' },
];


function categoryName(category: AdminResource['category']) {
  if (!category) return '—';
  return category.name;
}

function publishedAtLabel(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function isScheduled(value?: string | null) {
  if (!value) return false;
  const time = new Date(value).getTime();
  return !Number.isNaN(time) && time > Date.now();
}

export function ResourcesPage() {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [keyword, setKeyword] = useState(() => searchParams.get('search') ?? '');
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [categoryFilter, setCategoryFilter] = useState<number | undefined>(undefined);
  const [statusFilter, setStatusFilter] = useState<boolean | undefined>(undefined);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [editing, setEditing] = useState<AdminResource | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [priceForm] = Form.useForm<{ mode: string; value: number; includeMemberPrice: boolean }>();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [form] = Form.useForm<ResourceForm>();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(keyword.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const resourcesQuery = useQuery({
    queryKey: ['admin-resources', page, pageSize, search, categoryFilter, statusFilter, sortBy, sortDirection],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sortBy, sortDirection });
      if (search) params.set('search', search);
      if (categoryFilter !== undefined) params.set('categoryId', String(categoryFilter));
      if (statusFilter !== undefined) params.set('isActive', String(statusFilter));
      return apiRequest<AdminResourcePage>(`/admin/resources?${params.toString()}`);
    },
  });
  const categoriesQuery = useQuery({
    queryKey: ['admin-categories', 'options'],
    queryFn: () => apiRequest<PagedResult<AdminCategory>>('/admin/categories?page=1&pageSize=100'),
  });
  const categories = categoriesQuery.data?.items ?? [];

  const create = useMutation({
    mutationFn: async (input: ResourcePayload) =>
      apiRequest('/admin/resources', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      message.success('资源已创建');
      setIsCreating(false);
      form.resetFields();
      await queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const update = useMutation({
    mutationFn: async (input: ResourcePayload & { id: number }) =>
      apiRequest(`/admin/resources/${input.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...input,
          tags: input.tags,
        }),
      }),
    onSuccess: async () => {
      message.success('资源已更新');
      setEditing(null);
      form.resetFields();
      await queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const toggleStatus = useMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) =>
      apiRequest(`/admin/resources/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: async (_data, variables) => {
      message.success(variables.isActive ? '资源已上架' : '资源已下架');
      await queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const deleteResource = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/resources/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      message.success('资源已删除');
      setSelectedRowKeys([]);
      await queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const batchStatus = useMutation({
    mutationFn: async (isActive: boolean) => apiRequest('/admin/resources/batch-status', {
      method: 'POST',
      body: JSON.stringify({ ids: selectedRowKeys.map(Number), isActive }),
    }),
    onSuccess: async (_data, isActive) => {
      message.success(isActive ? '已批量上架' : '已批量下架');
      setSelectedRowKeys([]);
      await queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const batchPrice = useMutation({
    mutationFn: async (input: { mode: string; value: number; includeMemberPrice: boolean }) =>
      apiRequest('/admin/resources/batch-price', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedRowKeys.map(Number), ...input }),
      }),
    onSuccess: async () => {
      message.success('批量改价完成');
      setPriceModalOpen(false);
      setSelectedRowKeys([]);
      priceForm.resetFields();
      await queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const importCsv = useMutation({
    mutationFn: async (file: File) => {
      const data = new FormData();
      data.append('file', file);
      return apiForm<{ imported: number; failed: number; errors: string[] }>('/admin/resources/import', data);
    },
    onSuccess: async (result) => {
      message.success(`导入 ${result.imported} 个资源，失败 ${result.failed} 行`);
      if (result.failed > 0) message.warning(result.errors.slice(0, 3).join('；'));
      await queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const openCreator = () => {
    setEditing(null);
    setIsCreating(true);
    form.setFieldsValue({
      title: '',
      slug: '',
      summary: '',
      description: '',
      coverImage: '',
      categoryId: categories[0]?.id ?? 0,
      price: 0,
      memberPrice: 0,
      isFeatured: false,
      vipIncluded: false,
      demoUrl: '',
      panUrl: '',
      extractionCode: '',
      tags: '',
      version: '',
      fileList: '',
      compatibility: '',
      changelog: '',
      previewImages: '',
      inventoryCapacity: 999,
      deliveryExpireDays: 30,
      deliveryMaxOpenCount: 5,
      deliveryWatermarkText: '',
      publishedAt: dayjs(),
      seoTitle: '',
      seoDescription: '',
      focusKeyword: '',
      faqItems: [],
    });
  };

  const openEditor = (resource: AdminResource) => {
    setIsCreating(false);
    setEditing(resource);
    form.setFieldsValue({
      title: resource.title,
      slug: resource.slug,
      summary: resource.summary ?? '',
      description: resource.description ?? '',
      coverImage: resource.coverImage ?? '',
      categoryId: resource.category?.id ?? categories[0]?.id ?? 0,
      price: resource.price,
      memberPrice: resource.memberPrice ?? resource.price,
      isFeatured: Boolean(resource.isFeatured),
      vipIncluded: Boolean(resource.vipIncluded),
      demoUrl: resource.admin?.demoUrl ?? '',
      panUrl: resource.admin?.panUrl ?? '',
      extractionCode: resource.admin?.extractionCode ?? '',
      tags: (resource.tags ?? []).join(','),
      version: resource.version ?? '',
      fileList: resource.admin?.fileList ?? '',
      compatibility: resource.admin?.compatibility ?? '',
      changelog: resource.admin?.changelog ?? '',
      previewImages: (resource.previewImages ?? []).join('\n'),
      inventoryCapacity: resource.inventoryCapacity ?? 999,
      deliveryExpireDays: resource.deliveryExpireDays ?? 30,
      deliveryMaxOpenCount: resource.deliveryMaxOpenCount ?? 5,
      deliveryWatermarkText: resource.deliveryWatermarkText ?? '',
      publishedAt: resource.publishedAt ? dayjs(resource.publishedAt) : dayjs(),
      seoTitle: resource.admin?.seoTitle ?? '',
      seoDescription: resource.admin?.seoDescription ?? '',
      focusKeyword: resource.admin?.focusKeyword ?? '',
      faqItems: resource.admin?.faqItems ?? [],
    });
  };

  const columns: ColumnsType<AdminResource> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '标题', dataIndex: 'title', ellipsis: true, render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: 'URL 标识', dataIndex: 'slug', width: 220, ellipsis: true, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '分类', dataIndex: 'category', width: 110, render: categoryName },
    { title: '价格', dataIndex: 'price', width: 100, align: 'right', render: (value: number) => Number(value).toFixed(2) },
    { title: '会员价下限', dataIndex: 'memberPrice', width: 110, align: 'right', render: (value?: number) => Number(value ?? 0) > 0 ? Number(value).toFixed(2) : '未设置' },
    { title: '已售', dataIndex: 'sales', width: 80, align: 'right', render: (value?: number) => value ?? 0 },
    { title: '可售', dataIndex: 'inventoryAvailable', width: 80, align: 'right', render: (value?: number) => value ?? '—' },
    { title: '标签', dataIndex: 'consignment', width: 80, render: (value?: boolean) => value ? <Tag color="purple">寄售</Tag> : <Tag>直营</Tag> },
    { title: '推荐', dataIndex: 'isFeatured', width: 70, render: (value?: boolean) => value ? <Tag color="gold">推荐</Tag> : '—' },
    { title: '状态', dataIndex: 'isActive', width: 80, render: (value?: boolean) => value === false ? <Tag color="red">已下架</Tag> : <Tag color="green">在售</Tag> },
    {
      title: 'SEO',
      width: 90,
      align: 'center',
      render: (_, resource) => {
        const score = resource.admin?.seoScore ?? 0;
        const color = score >= 80 ? 'green' : score >= 50 ? 'orange' : 'red';
        const issues = resource.admin?.seoIssues ?? [];
        return (
          <Tooltip title={issues.length ? `待完善：${issues.join('、')}` : 'SEO 信息完整'}>
            <Tag color={color}>{score} 分</Tag>
          </Tooltip>
        );
      },
    },
    {
      title: '上架时间',
      dataIndex: 'publishedAt',
      width: 180,
      render: (value?: string | null) => isScheduled(value)
        ? <Tag color="orange">定时 {publishedAtLabel(value)}</Tag>
        : publishedAtLabel(value),
    },
    {
      title: '操作',
      width: 230,
      render: (_, resource) => (
        <Space size={4}>
          <Button size="small" onClick={() => openEditor(resource)}>编辑</Button>
          <Popconfirm
            title={resource.isActive === false ? '确认上架该资源？' : '确认下架该资源？'}
            description={resource.isActive === false ? '上架后会重新出现在公开商城。' : '下架后公开详情和下单将不可用。'}
            onConfirm={() => toggleStatus.mutate({ id: resource.id, isActive: resource.isActive === false })}
          >
            <Button size="small" danger={resource.isActive !== false} loading={toggleStatus.isPending}>
              {resource.isActive === false ? '上架' : '下架'}
            </Button>
          </Popconfirm>
          <Popconfirm
            title="确认永久删除该资源？"
            description="删除后不可恢复；关联的收藏、评论、交付凭证会清理，历史订单保留商品快照。"
            okText="删除"
            okButtonProps={{ danger: true }}
            onConfirm={() => deleteResource.mutate(resource.id)}
          >
            <Button size="small" danger loading={deleteResource.isPending}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <section>
      <div className="admin-page-head">
        <div><h1>资源管理</h1><p>新建、编辑、上下架和删除资源；删除会清理关联收藏、评论和交付凭证，历史订单保留快照；支持自定义上架时间和 CSV 导入（publishedAt 列），关键变更会写审计日志。</p></div>
        <Button type="primary" onClick={openCreator}>新建资源</Button>
      </div>
      {resourcesQuery.error ? <Alert type="error" showIcon message={resourcesQuery.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar">
          <Space>
            <Input.Search
              allowClear
              placeholder="搜索标题或 URL 标识"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              style={{ width: 240 }}
            />
            <Select
              allowClear
              placeholder="全部分类"
              style={{ width: 150 }}
              value={categoryFilter}
              onChange={(value) => { setCategoryFilter(value); setPage(1); }}
              options={categories.map((category) => ({ value: category.id, label: category.name }))}
            />
            <Select
              allowClear
              placeholder="全部状态"
              style={{ width: 120 }}
              value={statusFilter}
              onChange={(value) => { setStatusFilter(value); setPage(1); }}
              options={[{ value: true, label: '在售' }, { value: false, label: '已下架' }]}
            />
            <Select
              placeholder="排序字段"
              style={{ width: 130 }}
              value={sortBy}
              onChange={(value) => { setSortBy(value); setPage(1); }}
              options={RESOURCE_SORT_OPTIONS}
            />
            <Select
              style={{ width: 90 }}
              value={sortDirection}
              onChange={(value) => { setSortDirection(value); setPage(1); }}
              options={[{ value: 'desc', label: '降序' }, { value: 'asc', label: '升序' }]}
            />
            <Typography.Text type="secondary">共 {resourcesQuery.data?.total ?? 0} 条</Typography.Text>
          </Space>
          <Space wrap>
            <Button disabled={!selectedRowKeys.length} loading={batchStatus.isPending} onClick={() => batchStatus.mutate(true)}>批量上架</Button>
            <Button disabled={!selectedRowKeys.length} loading={batchStatus.isPending} onClick={() => batchStatus.mutate(false)}>批量下架</Button>
            <Button disabled={!selectedRowKeys.length} onClick={() => { priceForm.setFieldsValue({ mode: 'increase_percent', value: 10, includeMemberPrice: false }); setPriceModalOpen(true); }}>批量改价</Button>
            <Button onClick={() => void apiDownload('/admin/resources/export', 'resources.csv').catch((error: Error) => message.error(error.message))}>导出 CSV</Button>
            <Button loading={importCsv.isPending} onClick={() => fileInputRef.current?.click()}>导入 CSV</Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) importCsv.mutate(file);
                event.currentTarget.value = '';
              }}
            />
          </Space>
        </div>
        {isMobile ? (
          <div className="admin-mobile-records" aria-label="资源列表">
            {(resourcesQuery.data?.items ?? []).map((resource) => (
              <Card key={resource.id} size="small" className="admin-mobile-record" loading={resourcesQuery.isLoading}>
                <div className="admin-mobile-record__head">
                  <Checkbox
                    checked={selectedRowKeys.includes(resource.id)}
                    onChange={(event) => setSelectedRowKeys((current) => event.target.checked ? [...current, resource.id] : current.filter((key) => key !== resource.id))}
                  >
                    <span className="admin-mobile-record__mono">#{resource.id}</span>
                  </Checkbox>
                  {resource.isActive === false ? <Tag color="red">已下架</Tag> : <Tag color="green">在售</Tag>}
                </div>
                <strong className="admin-mobile-record__title">{resource.title}</strong>
                <Typography.Text code className="admin-mobile-record__slug">{resource.slug}</Typography.Text>
                <div className="admin-mobile-record__meta">
                  <span>{categoryName(resource.category)}</span>
                  <span>价格 {Number(resource.price).toFixed(2)}</span>
                  <span>会员价 {Number(resource.memberPrice ?? 0).toFixed(2)}</span>
                </div>
                <div className="admin-mobile-record__meta">
                  <span>已售 {resource.sales ?? 0}</span>
                  <span>可售 {resource.inventoryAvailable ?? '—'}</span>
                  {resource.isFeatured ? <Tag color="gold">推荐</Tag> : null}
                  <Tooltip title={(resource.admin?.seoIssues ?? []).length ? `待完善：${(resource.admin?.seoIssues ?? []).join('、')}` : 'SEO 信息完整'}>
                    <Tag color={(resource.admin?.seoScore ?? 0) >= 80 ? 'green' : (resource.admin?.seoScore ?? 0) >= 50 ? 'orange' : 'red'}>
                      SEO {resource.admin?.seoScore ?? 0} 分
                    </Tag>
                  </Tooltip>
                </div>
                <div className="admin-mobile-record__meta">
                  {isScheduled(resource.publishedAt)
                    ? <Tag color="orange">定时 {publishedAtLabel(resource.publishedAt)}</Tag>
                    : <span>上架时间 {publishedAtLabel(resource.publishedAt)}</span>}
                </div>
                <Space wrap>
                  <Button size="small" onClick={() => openEditor(resource)}>编辑</Button>
                  <Popconfirm
                    title={resource.isActive === false ? '确认上架该资源？' : '确认下架该资源？'}
                    description={resource.isActive === false ? '上架后会重新出现在公开商城。' : '下架后公开详情和下单将不可用。'}
                    onConfirm={() => toggleStatus.mutate({ id: resource.id, isActive: resource.isActive === false })}
                  >
                    <Button size="small" danger={resource.isActive !== false} loading={toggleStatus.isPending}>
                      {resource.isActive === false ? '上架' : '下架'}
                    </Button>
                  </Popconfirm>
                  <Popconfirm
                    title="确认永久删除该资源？"
                    description="删除后不可恢复；关联的收藏、评论、交付凭证会清理，历史订单保留商品快照。"
                    okText="删除"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => deleteResource.mutate(resource.id)}
                  >
                    <Button size="small" danger loading={deleteResource.isPending}>删除</Button>
                  </Popconfirm>
                </Space>
              </Card>
            ))}
            {!resourcesQuery.isLoading && (resourcesQuery.data?.items.length ?? 0) === 0 ? <Typography.Text type="secondary">没有匹配的资源</Typography.Text> : null}
          </div>
        ) : (
          <Table<AdminResource>
            rowKey="id"
            loading={resourcesQuery.isLoading}
            columns={columns}
            dataSource={resourcesQuery.data?.items ?? []}
            rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys, preserveSelectedRowKeys: true }}
            pagination={false}
            scroll={{ x: 1500 }}
          />
        )}
        <ServerPager page={page} pageSize={pageSize} total={resourcesQuery.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>

      <Modal
        open={Boolean(editing) || isCreating}
        title={isCreating ? '新建资源' : `编辑资源 #${editing?.id ?? ''}`}
        width={720}
        styles={{ body: { maxHeight: '62vh', overflowY: 'auto' } }}
        okText={isCreating ? '创建' : '保存'}
        cancelText="取消"
        confirmLoading={create.isPending || update.isPending}
        onCancel={() => { if (!create.isPending && !update.isPending) { setEditing(null); setIsCreating(false); form.resetFields(); } }}
        onOk={() => form.submit()}
      >
        <Form<ResourceForm> form={form} layout="vertical" onFinish={(values) => {
          const payload: ResourcePayload = {
            ...values,
            publishedAt: values.publishedAt ? values.publishedAt.toISOString() : null,
          };
          if (editing) {
            update.mutate({ ...payload, id: editing.id });
          } else if (isCreating) {
            create.mutate(payload);
          }
        }}>
          <Space.Compact block>
            <Form.Item name="title" label="标题" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Input />
            </Form.Item>
            <Form.Item name="slug" label="URL 标识" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}>
              <Input />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="summary" label="摘要">
            <Input />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>

          <Divider plain>SEO 设置</Divider>
          <Space.Compact block>
            <Form.Item name="seoTitle" label="SEO 标题（10-60 字）" style={{ flex: 2 }}>
              <Input placeholder="留空则使用资源标题" maxLength={60} showCount />
            </Form.Item>
            <Form.Item name="focusKeyword" label="重点关键词" style={{ flex: 1, marginLeft: 12 }}>
              <Input placeholder="例如：传奇手游源码" maxLength={80} />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="seoDescription" label="SEO 描述（50-160 字）">
            <Input.TextArea rows={2} maxLength={160} showCount placeholder="留空则使用摘要或描述" />
          </Form.Item>
          <Form.List name="faqItems">
            {(fields, { add, remove }) => (
              <div style={{ display: 'grid', gap: 8 }}>
                <Space style={{ justifyContent: 'space-between' }}>
                  <Typography.Text strong>常见问题（FAQ）</Typography.Text>
                  <Button size="small" icon={<PlusOutlined />} onClick={() => add({ question: '', answer: '' })}>添加问题</Button>
                </Space>
                {fields.map((field) => (
                  <Card key={field.key} size="small">
                    <Space align="start" style={{ width: '100%' }}>
                      <div style={{ flex: 1, display: 'grid', gap: 8 }}>
                        <Form.Item
                          name={[field.name, 'question']}
                          rules={[{ required: true, message: '请填写问题' }]}
                          style={{ marginBottom: 0 }}
                        >
                          <Input placeholder="问题，例如：支持二次开发吗？" maxLength={200} />
                        </Form.Item>
                        <Form.Item
                          name={[field.name, 'answer']}
                          rules={[{ required: true, message: '请填写回答' }]}
                          style={{ marginBottom: 0 }}
                        >
                          <Input.TextArea rows={2} placeholder="回答内容" maxLength={1000} />
                        </Form.Item>
                      </div>
                      <Button type="text" danger icon={<MinusCircleOutlined />} onClick={() => remove(field.name)} aria-label="删除 FAQ" />
                    </Space>
                  </Card>
                ))}
              </div>
            )}
          </Form.List>

          <Space.Compact block>
            <Form.Item name="version" label="版本" style={{ flex: 1 }}>
              <Input placeholder="例如 1.2.0" />
            </Form.Item>
            <Form.Item name="compatibility" label="兼容环境" style={{ flex: 2, marginLeft: 12 }}>
              <Input placeholder="例如 .NET 10 / Node 22 / PostgreSQL 16" />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="fileList" label="文件清单（每行一项）">
            <Input.TextArea rows={4} placeholder={'src/app.tsx\nsrc/api.ts\nREADME.md'} />
          </Form.Item>
          <Form.Item name="changelog" label="更新日志">
            <Input.TextArea rows={4} placeholder={'1.2.0 增加规格字段\n1.1.0 修复支付回调'} />
          </Form.Item>
          <Form.Item name="previewImages" label="预览图 URL（每行一个）">
            <Input.TextArea rows={3} placeholder={'https://example.com/preview-1.png\nhttps://example.com/preview-2.png'} />
          </Form.Item>
          <Space.Compact block>
            <Form.Item name="inventoryCapacity" label="库存上限" style={{ flex: 1 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="deliveryExpireDays" label="交付有效天数" style={{ flex: 1, marginLeft: 12 }}>
              <InputNumber min={1} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="deliveryMaxOpenCount" label="可查看次数" style={{ flex: 1, marginLeft: 12 }}>
              <InputNumber min={1} style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="deliveryWatermarkText" label="交付水印">
            <Input placeholder="例如 ORDER-WATERMARK；留空则使用默认文案" />
          </Form.Item>
          <Space.Compact block>
            <Form.Item name="categoryId" label="分类" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Select options={categories.map((category) => ({ value: category.id, label: category.name }))} />
            </Form.Item>
            <Form.Item name="coverImage" label="封面 URL" style={{ flex: 2, marginLeft: 12 }}>
              <MediaAssetPicker purpose="resource" />
            </Form.Item>
          </Space.Compact>
          <Space.Compact block>
            <Form.Item name="price" label="价格" rules={[{ required: true }]} style={{ flex: 1 }}>
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="memberPrice"
              label="会员价下限（可选）"
              extra="留空或 0 表示不设置；实际会员价 = max(会员折扣计算价, 该下限)"
              style={{ flex: 1, marginLeft: 12 }}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="tags" label="标签（逗号分隔）" style={{ flex: 2, marginLeft: 12 }}>
              <Input />
            </Form.Item>
          </Space.Compact>
          <Form.Item
            name="publishedAt"
            label="上架时间"
            extra="早于当前时间会立即公开；未来时间到达前不会出现在公开商城，也不能下单。"
            rules={[{ required: true, message: '请选择上架时间' }]}
          >
            <DatePicker showTime format="YYYY-MM-DD HH:mm:ss" style={{ width: '100%' }} allowClear={false} />
          </Form.Item>
          <Space size={24}>
            <Form.Item name="isFeatured" label="首页推荐" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="vipIncluded" label="终身 VIP 免费" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Space>
          <Space.Compact block>
            <Form.Item name="panUrl" label="网盘链接" style={{ flex: 2 }}>
              <Input />
            </Form.Item>
            <Form.Item name="extractionCode" label="提取码" style={{ flex: 1, marginLeft: 12 }}>
              <Input />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="demoUrl" label="演示 URL">
            <Input />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={priceModalOpen}
        title="批量改价"
        okText="确认调整"
        cancelText="取消"
        confirmLoading={batchPrice.isPending}
        onCancel={() => { if (!batchPrice.isPending) { setPriceModalOpen(false); priceForm.resetFields(); } }}
        onOk={() => priceForm.submit()}
      >
        <p style={{ color: '#6c6c66' }}>已选择 {selectedRowKeys.length} 个资源。百分比调整按当前价格计算，结果保留两位小数。</p>
        <Form form={priceForm} layout="vertical" onFinish={(values) => batchPrice.mutate(values)}>
          <Form.Item name="mode" label="调整方式" rules={[{ required: true }]}>
            <Select options={[
              { value: 'increase_percent', label: '按百分比上调' },
              { value: 'decrease_percent', label: '按百分比下调' },
              { value: 'set', label: '统一设置为固定价格' },
            ]} />
          </Form.Item>
          <Form.Item name="value" label="数值" rules={[{ required: true }]}>
            <InputNumber min={0} precision={2} style={{ width: '100%' }} placeholder="百分比或固定价格" />
          </Form.Item>
          <Form.Item name="includeMemberPrice" label="同时调整会员价" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
