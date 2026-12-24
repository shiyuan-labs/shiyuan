import { Alert, App, Button, Card, Form, Grid, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tabs, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { FileOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { apiForm, apiRequest } from '../api/client';
import type { AdminMediaAsset, PagedResult } from '../api/types';
import { ImageCropModal } from '../components/ImageCropModal';
import { MediaAssetVersionsDrawer } from '../components/MediaAssetVersionsDrawer';
import { FileMediaLibrary } from '../components/FileMediaLibrary';
import { MediaLightbox } from '../components/MediaLightbox';
import { ServerPager } from '../components/ServerPager';

type AssetForm = { name: string; type: 'Image' | 'Video' | 'Document' | 'Other'; fileUrl: string; thumbnailUrl: string; altText: string; usageTag: string; sortOrder: number; isActive: boolean };
const emptyForm: AssetForm = { name: '', type: 'Image', fileUrl: '', thumbnailUrl: '', altText: '', usageTag: '', sortOrder: 0, isActive: true };

function formatBytes(size?: number) {
  if (!size || size <= 0) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

function assetFormat(asset: AdminMediaAsset) {
  if (asset.format) return asset.format;
  const path = asset.fileUrl.split('?')[0];
  const extension = path.split('.').pop();
  return extension && extension.length <= 6 ? extension.toUpperCase() : 'FILE';
}

function assetUpdatedAt(asset: AdminMediaAsset) {
  return asset.updatedAt || asset.createdAt;
}

function assetPreview(asset: AdminMediaAsset) {
  return { url: asset.fileUrl, type: asset.type, title: asset.name, contentType: asset.contentType };
}

function LegacyMediaAssetsPanel() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const [editing, setEditing] = useState<AdminMediaAsset | null>(null);
  const [creating, setCreating] = useState(false);
  const [previewing, setPreviewing] = useState<AdminMediaAsset | null>(null);
  const [cropping, setCropping] = useState<AdminMediaAsset | null>(null);
  const [versionAsset, setVersionAsset] = useState<AdminMediaAsset | null>(null);
  const [search, setSearch] = useState('');
  const [type, setType] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<AssetForm>();
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const query = useQuery({
    queryKey: ['admin-media-assets', page, pageSize, search, type],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (type) params.set('type', type);
      return apiRequest<PagedResult<AdminMediaAsset>>(`/admin/media-assets?${params.toString()}`);
    },
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-media-assets'] });
  const save = useMutation({
    mutationFn: async (input: AssetForm & { id?: number }) => apiRequest(input.id ? `/admin/media-assets/${input.id}` : '/admin/media-assets', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success(editing ? '素材已更新' : '素材已创建'); close(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const data = new FormData();
      data.append('file', file);
      data.append('name', file.name.replace(/\.[^.]+$/, ''));
      data.append('purpose', 'general');
      return apiForm<AdminMediaAsset>('/admin/media-assets/upload', data);
    },
    onSuccess: async (asset) => {
      message.success(`图片已压缩并上传：${asset.name}`);
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });
  const uploadVideo = useMutation({
    mutationFn: async (file: File) => {
      const data = new FormData();
      data.append('file', file);
      data.append('name', file.name.replace(/\.[^.]+$/, ''));
      return apiForm<AdminMediaAsset>('/admin/media-assets/upload-video', data);
    },
    onSuccess: async (asset) => {
      message.success(`视频已上传：${asset.name}`);
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/media-assets/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('素材已删除'); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });

  function close() { setEditing(null); setCreating(false); form.resetFields(); }
  function open(item?: AdminMediaAsset) {
    if (item) { setEditing(item); setCreating(false); form.setFieldsValue({ name: item.name, type: ['Video', 'Document', 'Other'].includes(item.type) ? item.type as AssetForm['type'] : 'Image', fileUrl: item.fileUrl, thumbnailUrl: item.thumbnailUrl ?? '', altText: item.altText ?? '', usageTag: item.usageTag ?? '', sortOrder: item.sortOrder, isActive: item.isActive !== false }); }
    else { setEditing(null); setCreating(true); form.setFieldsValue(emptyForm); }
  }

  const previewCell = (item: AdminMediaAsset) => {
    const hasImage = item.type === 'Image' && (item.thumbnailUrl || item.fileUrl);
    return (
      <button type="button" className="admin-media-thumb" onClick={() => setPreviewing(item)} aria-label={`预览 ${item.name}`}>
        {hasImage ? <img src={item.thumbnailUrl || item.fileUrl} alt="" /> : item.type === 'Video' ? <PlayCircleOutlined /> : <FileOutlined />}
      </button>
    );
  };

  const columns: ColumnsType<AdminMediaAsset> = [
    { title: '预览', width: 90, render: (_, item) => previewCell(item) },
    { title: '名称', dataIndex: 'name', width: 200, ellipsis: true, render: (value: string, item) => <Button type="link" className="admin-media-name" onClick={() => setPreviewing(item)}>{value}</Button> },
    { title: '类型', dataIndex: 'type', width: 90, render: (value: string) => <Tag>{value}</Tag> },
    { title: '格式', width: 90, render: (_, item) => <Typography.Text code>{assetFormat(item)}</Typography.Text> },
    { title: '大小', width: 100, align: 'right', render: (_, item) => formatBytes(item.fileSize) },
    { title: '更新时间', width: 170, render: (_, item) => assetUpdatedAt(item) ? new Date(assetUpdatedAt(item)!).toLocaleString('zh-CN', { hour12: false }) : '—' },
    { title: '用途', dataIndex: 'usageTag', width: 130, render: (value?: string) => value || '—' },
    { title: '状态', dataIndex: 'isActive', width: 80, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    {
      title: '操作',
      width: 300,
      fixed: 'right',
      render: (_, item) => <Space size={4} wrap><Button size="small" onClick={() => setPreviewing(item)}>预览</Button>{item.type === 'Image' ? <><Button size="small" onClick={() => setCropping(item)}>裁剪</Button><Button size="small" onClick={() => setVersionAsset(item)}>历史</Button></> : null}<Button size="small" onClick={() => open(item)}>编辑</Button><Popconfirm title="确认删除该素材？" onConfirm={() => remove.mutate(item.id)}><Button size="small" danger loading={remove.isPending}>删除</Button></Popconfirm></Space>,
    },
  ];

  return (
    <div>
      <div className="admin-table-toolbar" style={{ marginBottom: 16, justifyContent: 'flex-end' }}>
        <Space wrap>
          <Button onClick={() => imageInputRef.current?.click()} loading={upload.isPending}>上传图片</Button>
          <Button onClick={() => videoInputRef.current?.click()} loading={uploadVideo.isPending}>上传视频</Button>
          <Button type="primary" onClick={() => open()}>新建素材</Button>
          <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) upload.mutate(file); event.target.value = ''; }} />
          <input ref={videoInputRef} type="file" accept="video/mp4,video/webm,video/ogg" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) uploadVideo.mutate(file); event.target.value = ''; }} />
        </Space>
      </div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索名称、用途或 Alt" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 260 }} /><Select allowClear placeholder="全部类型" style={{ width: 130 }} value={type} onChange={(value) => { setType(value); setPage(1); }} options={['Image', 'Video', 'Document', 'Other'].map((value) => ({ value, label: value }))} /><Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text></Space></div>
        {isMobile ? (
          <div className="admin-mobile-records" aria-label="素材列表">
            {(query.data?.items ?? []).map((item) => (
              <Card key={item.id} size="small" className="admin-mobile-record" loading={query.isLoading}>
                <div className="admin-media-card">
                  {previewCell(item)}
                  <div>
                    <strong>{item.name}</strong>
                    <div className="admin-mobile-record__meta">
                      <span>{item.type}</span>
                      <span>{assetFormat(item)}</span>
                      <span>{formatBytes(item.fileSize)}</span>
                    </div>
                    <Typography.Text type="secondary" style={{ fontSize: 11 }}>更新：{assetUpdatedAt(item) ? new Date(assetUpdatedAt(item)!).toLocaleString('zh-CN', { hour12: false }) : '—'}</Typography.Text>
                  </div>
                </div>
                <Space wrap>
                  <Button size="small" onClick={() => setPreviewing(item)}>预览</Button>
                  {item.type === 'Image' ? <><Button size="small" onClick={() => setCropping(item)}>裁剪</Button><Button size="small" onClick={() => setVersionAsset(item)}>历史</Button></> : null}
                  <Button size="small" onClick={() => open(item)}>编辑</Button>
                  <Popconfirm title="确认删除该素材？" onConfirm={() => remove.mutate(item.id)}><Button size="small" danger loading={remove.isPending}>删除</Button></Popconfirm>
                </Space>
              </Card>
            ))}
            {!query.isLoading && (query.data?.items.length ?? 0) === 0 ? <Typography.Text type="secondary">没有匹配的素材</Typography.Text> : null}
          </div>
        ) : (
          <Table<AdminMediaAsset> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1220 }} />
        )}
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal open={Boolean(editing) || creating} title={editing ? `编辑素材 #${editing.id}` : '新建素材'} width={680} okText={editing ? '保存' : '创建'} cancelText="取消" confirmLoading={save.isPending} onCancel={() => { if (!save.isPending) close(); }} onOk={() => form.submit()}>
        <Form<AssetForm> form={form} layout="vertical" onFinish={(values) => save.mutate({ ...values, id: editing?.id })}>
          <Space.Compact block><Form.Item name="name" label="名称" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="type" label="类型" style={{ flex: 1, marginLeft: 12 }}><Select options={['Image', 'Video', 'Document', 'Other'].map((value) => ({ value, label: value }))} /></Form.Item></Space.Compact>
          <Form.Item name="fileUrl" label="文件 URL" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="thumbnailUrl" label="缩略图 URL"><Input /></Form.Item>
          <Form.Item name="altText" label="Alt 文本"><Input /></Form.Item>
          <Space.Compact block><Form.Item name="usageTag" label="用途标签" style={{ flex: 1 }}><Input placeholder="例如 home-hero" /></Form.Item><Form.Item name="sortOrder" label="排序" style={{ flex: 1, marginLeft: 12 }}><InputNumber style={{ width: '100%' }} /></Form.Item><Form.Item name="isActive" label="启用" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item></Space.Compact>
        </Form>
      </Modal>
      <MediaLightbox media={previewing ? assetPreview(previewing) : null} onClose={() => setPreviewing(null)} />
      <ImageCropModal
        open={Boolean(cropping)}
        asset={cropping}
        onClose={() => setCropping(null)}
        onSaved={async () => { setCropping(null); await invalidate(); }}
      />
      <MediaAssetVersionsDrawer
        open={Boolean(versionAsset)}
        asset={versionAsset}
        onClose={() => setVersionAsset(null)}
        onRestored={async (restored) => { setVersionAsset(restored); await invalidate(); }}
      />
    </div>
  );
}

export function MediaAssetsPage() {
  return (
    <section>
      <div className="admin-page-head">
        <div>
          <h1>素材库</h1>
          <p>文件系统素材库：按文件夹管理资源图片，支持新建文件夹、上传图片和视频，并可直接用于资源封面、轮播图和文章封面。</p>
        </div>
      </div>
      <Tabs
        defaultActiveKey="files"
        items={[
          { key: 'files', label: '文件素材', children: <FileMediaLibrary /> },
          { key: 'legacy', label: '旧版素材', children: <LegacyMediaAssetsPanel /> },
        ]}
      />
    </section>
  );
}
