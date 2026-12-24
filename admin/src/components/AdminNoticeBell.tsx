import { Badge, Button, Drawer, Empty, Space, Tag, Typography } from 'antd';
import { BellOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import { adminTaskPath } from './adminNoticeLink';

type AdminTaskNotice = {
  id: number;
  title: string;
  summary?: string;
  content?: string;
  level?: string;
  processingStatus?: string;
  processedBy?: string;
  processResult?: string;
  processedAt?: string;
  linkUrl?: string;
  referenceType?: string;
  referenceId?: number;
  createdAt?: string;
  isRead?: boolean;
};

type NoticeResponse = { unreadCount?: number; items?: AdminTaskNotice[] };

export function AdminNoticeBell() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ['admin-task-notices'],
    queryFn: () => apiRequest<NoticeResponse>('/account/notices?kind=admin'),
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-task-notices'] });
  const markRead = useMutation({
    mutationFn: async (id: number) => apiRequest(`/account/notices/${id}/read`, { method: 'POST' }),
    onSuccess: invalidate,
  });
  const markAll = useMutation({
    mutationFn: async () => apiRequest('/account/notices/read-all?kind=admin', { method: 'POST' }),
    onSuccess: invalidate,
  });

  const items = query.data?.items ?? [];
  const unread = items.filter((item) => !item.isRead).length;

  function openNotice(item: AdminTaskNotice) {
    if (!item.isRead) markRead.mutate(item.id);
    const target = adminTaskPath(item.linkUrl);
    if (target) {
      window.location.assign(target);
    }
  }

  return (
    <>
      <Badge count={unread} size="small" offset={[-2, 2]}>
        <Button
          type="text"
          icon={<BellOutlined />}
          aria-label={`后台通知${unread > 0 ? `，${unread}条未读` : ''}`}
          onClick={() => setOpen(true)}
        />
      </Badge>
      <Drawer
        title="后台通知"
        open={open}
        onClose={() => setOpen(false)}
        width="min(420px, 100vw)"
        extra={unread > 0 ? <Button size="small" loading={markAll.isPending} onClick={() => markAll.mutate()}>全部已读</Button> : null}
      >
        {query.isLoading ? <Typography.Text type="secondary">加载中…</Typography.Text> : null}
        {!query.isLoading && items.length === 0 ? <Empty description="暂无后台任务通知" /> : null}
        <Space direction="vertical" size={10} style={{ width: '100%' }}>
          {items.map((item) => (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              onClick={() => openNotice(item)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') openNotice(item); }}
              style={{
                display: 'grid',
                gap: 6,
                border: `1px solid ${item.isRead ? 'var(--ant-color-split, #f0f0f0)' : 'var(--ant-color-primary-border, #91caff)'}`,
                borderRadius: 8,
                background: item.isRead ? 'transparent' : 'var(--ant-color-primary-bg, #e6f4ff)',
                padding: 12,
                cursor: item.linkUrl ? 'pointer' : 'default',
              }}
            >
              <Space wrap>
                <Typography.Text strong>{item.title}</Typography.Text>
                <Tag color={item.processingStatus === 'Processed' ? 'green' : 'gold'}>
                  {item.processingStatus === 'Processed' ? '已处理' : '待处理'}
                </Tag>
                {item.level === 'Warning' ? <Tag color="orange">需关注</Tag> : null}
              </Space>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.summary || item.content || ''}</Typography.Text>
              {item.processedBy || item.processResult ? (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  处理人：{item.processedBy || '—'} · {item.processResult || '—'}
                </Typography.Text>
              ) : null}
              <Space>
                {item.createdAt ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>{new Date(item.createdAt).toLocaleString('zh-CN', { hour12: false })}</Typography.Text> : null}
                {item.linkUrl ? <Typography.Link>前往处理</Typography.Link> : null}
              </Space>
            </div>
          ))}
        </Space>
      </Drawer>
    </>
  );
}
