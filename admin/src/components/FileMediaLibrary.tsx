import { App, Breadcrumb, Button, Card, Empty, Input, Modal, Popconfirm, Space, Spin, Tag, Typography } from 'antd';
import {
  DeleteOutlined,
  FileImageOutlined,
  FolderOpenOutlined,
  HomeOutlined,
  PlusOutlined,
  UploadOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { apiForm, apiRequest } from '../api/client';
import type { AdminMediaLibraryEntry, AdminMediaLibraryListing } from '../api/types';
import { MediaLightbox } from './MediaLightbox';
import './FileMediaLibrary.css';

type FileMediaLibraryProps = {
  mode?: 'manage' | 'select';
  onSelect?: (url: string) => void;
};

function formatBytes(size?: number) {
  if (!size || size <= 0) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

export function FileMediaLibrary({ mode = 'manage', onSelect }: FileMediaLibraryProps) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [path, setPath] = useState('');
  const [search, setSearch] = useState('');
  const [preview, setPreview] = useState<AdminMediaLibraryEntry | null>(null);
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const query = useQuery({
    queryKey: ['admin-media-library', path],
    queryFn: () => apiRequest<AdminMediaLibraryListing>(`/admin/media-library?path=${encodeURIComponent(path)}`),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-media-library'] });
  const entries = query.data?.entries ?? [];
  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return keyword ? entries.filter((entry) => entry.name.toLowerCase().includes(keyword)) : entries;
  }, [entries, search]);
  const segments = path ? path.split('/') : [];
  const accept = mode === 'select' ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/ogg';

  const createFolder = useMutation({
    mutationFn: async () => apiRequest('/admin/media-library/folders', {
      method: 'POST',
      body: JSON.stringify({ path, name: folderName }),
    }),
    onSuccess: async () => {
      message.success('文件夹已创建');
      setFolderOpen(false);
      setFolderName('');
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (entry: AdminMediaLibraryEntry) => apiRequest(`/admin/media-library?path=${encodeURIComponent(entry.path)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      message.success('已删除');
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  async function uploadFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const data = new FormData();
        data.append('path', path);
        data.append('file', file);
        try {
          await apiForm<AdminMediaLibraryEntry>('/admin/media-library/upload', data);
        } catch (error) {
          message.error(`${file.name}：${error instanceof Error ? error.message : '上传失败'}`);
        }
      }
      message.success('上传完成');
      await invalidate();
    } finally {
      setUploading(false);
    }
  }

  function breadcrumbItems() {
    const items = [{
      title: (
        <button type="button" className="file-media-crumb" onClick={() => setPath('')}>
          <HomeOutlined /> 素材库
        </button>
      ),
    }];
    segments.forEach((segment, index) => {
      const target = segments.slice(0, index + 1).join('/');
      items.push({
        title: (
          <button type="button" className="file-media-crumb" onClick={() => setPath(target)}>
            {segment}
          </button>
        ),
      });
    });
    return items;
  }

  function openEntry(entry: AdminMediaLibraryEntry) {
    if (entry.type === 'folder') {
      setPath(entry.path);
      setSearch('');
      return;
    }
    if (mode === 'select' && entry.type === 'image' && entry.url) {
      onSelect?.(entry.url);
      return;
    }
    setPreview(entry);
  }

  return (
    <div className="file-media-library">
      <div className="file-media-toolbar">
        <Breadcrumb items={breadcrumbItems()} />
        <Space wrap>
          <Input.Search allowClear placeholder="搜索当前文件夹" value={search} onChange={(event) => setSearch(event.target.value)} style={{ width: 220 }} />
          <Button icon={<PlusOutlined />} onClick={() => setFolderOpen(true)}>新建文件夹</Button>
          <Button type="primary" icon={<UploadOutlined />} loading={uploading} onClick={() => fileInputRef.current?.click()}>
            {mode === 'select' ? '上传图片' : '上传文件'}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept={accept}
            multiple
            hidden
            onChange={(event) => { void uploadFiles(event.currentTarget.files); event.currentTarget.value = ''; }}
          />
        </Space>
      </div>

      {query.error ? <Typography.Text type="danger">{query.error.message}</Typography.Text> : null}
      {query.isLoading ? <div className="file-media-loading"><Spin /></div> : null}
      {!query.isLoading && visible.length === 0 ? <Empty description="当前文件夹为空" /> : null}

      <div className="file-media-grid">
        {visible.map((entry) => (
          <Card key={entry.path} size="small" className="file-media-card">
            <button type="button" className="file-media-card__main" onClick={() => openEntry(entry)} title={entry.name}>
              {entry.type === 'folder' ? (
                <span className="file-media-card__icon file-media-card__icon--folder"><FolderOpenOutlined /></span>
              ) : entry.type === 'image' && entry.url ? (
                <img className="file-media-card__image" src={entry.url} alt={entry.name} loading="lazy" />
              ) : entry.type === 'video' ? (
                <span className="file-media-card__icon"><VideoCameraOutlined /></span>
              ) : (
                <span className="file-media-card__icon"><FileImageOutlined /></span>
              )}
              <span className="file-media-card__body">
                <strong>{entry.name}</strong>
                <span>{entry.type === 'folder' ? '文件夹' : `${formatBytes(entry.size)} · ${new Date(entry.modifiedAt).toLocaleDateString('zh-CN')}`}</span>
              </span>
            </button>
            {mode === 'manage' ? (
              <Popconfirm
                title={entry.type === 'folder' ? '确认删除该文件夹？文件夹必须为空。' : '确认删除该文件？'}
                okText="删除"
                cancelText="取消"
                onConfirm={() => remove.mutate(entry)}
              >
                <Button size="small" type="text" danger icon={<DeleteOutlined />} loading={remove.isPending} aria-label={`删除 ${entry.name}`} />
              </Popconfirm>
            ) : entry.type === 'image' ? (
              <Tag color="blue" className="file-media-card__select">选择</Tag>
            ) : null}
          </Card>
        ))}
      </div>

      <Modal
        open={folderOpen}
        title="新建文件夹"
        okText="创建"
        cancelText="取消"
        confirmLoading={createFolder.isPending}
        onCancel={() => { if (!createFolder.isPending) { setFolderOpen(false); setFolderName(''); } }}
        onOk={() => createFolder.mutate()}
      >
        <Typography.Text type="secondary">当前位置：/{path || '素材库'}</Typography.Text>
        <Input autoFocus placeholder="文件夹名称" value={folderName} onChange={(event) => setFolderName(event.target.value)} onPressEnter={() => createFolder.mutate()} style={{ marginTop: 12 }} />
      </Modal>

      <MediaLightbox
        media={preview && preview.url ? {
          url: preview.url,
          type: preview.type === 'video' ? 'Video' : 'Image',
          title: preview.name,
        } : null}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}
