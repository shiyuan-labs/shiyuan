import { App, Button, Card, Drawer, Empty, Popconfirm, Space, Tag, Typography } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import type { AdminMediaAsset, AdminMediaAssetVersion } from '../api/types';
import './MediaAssetVersionsDrawer.css';

type VersionResponse = {
  current: AdminMediaAsset;
  items: AdminMediaAssetVersion[];
};

type MediaAssetVersionsDrawerProps = {
  open: boolean;
  asset: AdminMediaAsset | null;
  onClose: () => void;
  onRestored: (asset: AdminMediaAsset) => void;
};

function formatBytes(size?: number) {
  if (!size || size <= 0) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

function formatDate(value?: string) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';
}

export function MediaAssetVersionsDrawer({ open, asset, onClose, onRestored }: MediaAssetVersionsDrawerProps) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['admin-media-asset-versions', asset?.id],
    enabled: open && Boolean(asset),
    queryFn: () => apiRequest<VersionResponse>(`/admin/media-assets/${asset!.id}/versions`),
  });

  const restore = useMutation({
    mutationFn: async (versionId: number) => apiRequest<AdminMediaAsset>(`/admin/media-assets/${asset!.id}/versions/${versionId}/restore`, { method: 'POST' }),
    onSuccess: async (restored) => {
      message.success('已回退到该版本，回退前的图片已保存为新版本');
      await queryClient.invalidateQueries({ queryKey: ['admin-media-asset-versions', asset?.id] });
      await queryClient.invalidateQueries({ queryKey: ['admin-media-assets'] });
      onRestored(restored);
    },
    onError: (error: Error) => message.error(error.message),
  });

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`历史版本 · ${asset?.name ?? ''}`}
      width={Math.min(560, typeof window === 'undefined' ? 560 : window.innerWidth)}
    >
      <div className="media-versions">
        {query.data?.current ? (
          <Card size="small" className="media-version media-version--current">
            <div className="media-version__preview"><img src={query.data.current.thumbnailUrl || query.data.current.fileUrl} alt="" /></div>
            <div className="media-version__body">
              <Space wrap><Tag color="green">当前版本</Tag><Typography.Text type="secondary">{formatDate(query.data.current.updatedAt || query.data.current.createdAt)}</Typography.Text></Space>
              <Typography.Text type="secondary">{query.data.current.format} · {formatBytes(query.data.current.fileSize)}</Typography.Text>
            </div>
          </Card>
        ) : null}

        {query.isLoading ? <Typography.Text type="secondary">加载中…</Typography.Text> : null}
        {!query.isLoading && (query.data?.items.length ?? 0) === 0 ? <Empty description="暂无历史版本，裁剪或替换图片后会自动保存" /> : null}
        {(query.data?.items ?? []).map((version) => (
          <Card key={version.id} size="small" className="media-version">
            <div className="media-version__preview"><img src={version.thumbnailUrl || version.fileUrl} alt="" /></div>
            <div className="media-version__body">
              <Space wrap>
                <Tag>历史版本</Tag>
                <Typography.Text type="secondary">{formatDate(version.createdAt)}</Typography.Text>
              </Space>
              <Typography.Text type="secondary">{version.format || 'FILE'} · {formatBytes(version.fileSize)}{version.note ? ` · ${version.note}` : ''}</Typography.Text>
              <Popconfirm title="确认回退到这个版本？当前图片会先保存为新的历史版本。" onConfirm={() => restore.mutate(version.id)}>
                <Button size="small" loading={restore.isPending}>回退到此版本</Button>
              </Popconfirm>
            </div>
          </Card>
        ))}
      </div>
    </Drawer>
  );
}
