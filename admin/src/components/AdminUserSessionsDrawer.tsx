import { App, Button, Drawer, Empty, Grid, Popconfirm, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import type { AdminUser, AdminUserSession, AdminUserSessionsResponse } from '../api/types';

type Props = {
  user: AdminUser | null;
  onClose: () => void;
};

const dateFormatter = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });

function formatDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

function deviceLabel(userAgent: string) {
  const ua = userAgent.toLowerCase();
  if (ua.includes('iphone')) return 'iPhone';
  if (ua.includes('ipad')) return 'iPad';
  if (ua.includes('android')) return 'Android';
  if (ua.includes('windows')) return 'Windows';
  if (ua.includes('mac os')) return 'macOS';
  if (ua.includes('linux')) return 'Linux';
  return '未知设备';
}

export function AdminUserSessionsDrawer({ user, onClose }: Props) {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const queryClient = useQueryClient();
  const sessionsQuery = useQuery({
    queryKey: ['admin-user-sessions', user?.id],
    enabled: Boolean(user),
    queryFn: () => apiRequest<AdminUserSessionsResponse>(`/admin/users/${user!.id}/sessions`),
  });

  const revoke = useMutation({
    mutationFn: (sessionId: number) =>
      apiRequest(`/admin/users/${user!.id}/sessions/${sessionId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      message.success('该设备已退出登录');
      await queryClient.invalidateQueries({ queryKey: ['admin-user-sessions', user?.id] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  const forceLogout = useMutation({
    mutationFn: () => apiRequest(`/admin/users/${user!.id}/force-logout`, { method: 'POST' }),
    onSuccess: async () => {
      message.success('已强制下线，该用户所有登录令牌已失效');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-user-sessions', user?.id] }),
        queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
      ]);
    },
    onError: (error: Error) => message.error(error.message),
  });

  const columns: ColumnsType<AdminUserSession> = [
    {
      title: '类型',
      dataIndex: 'adminPortal',
      width: 90,
      render: (value: boolean) => value ? <Tag color="red">后台</Tag> : <Tag>前台</Tag>,
    },
    {
      title: '设备',
      width: 140,
      render: (_, session) => (
        <Space direction="vertical" size={0}>
          <strong>{deviceLabel(session.userAgent)}</strong>
          <Typography.Text type="secondary" ellipsis={{ tooltip: session.userAgent }} style={{ maxWidth: 180 }}>
            {session.userAgent || '浏览器信息未知'}
          </Typography.Text>
        </Space>
      ),
    },
    { title: 'IP', dataIndex: 'ipAddress', width: 140, render: (value: string) => value || '—' },
    { title: '最近使用', width: 160, render: (_, session) => formatDate(session.lastUsedAt || session.createdAt) },
    { title: '有效期至', width: 160, render: (_, session) => formatDate(session.expiresAt) },
    {
      title: '操作',
      width: 110,
      fixed: 'right',
      render: (_, session) => (
        <Popconfirm
          title="退出该设备？"
          description="该设备的登录令牌将立即失效。"
          okText="退出"
          cancelText="取消"
          onConfirm={() => revoke.mutate(session.id)}
        >
          <Button size="small" danger loading={revoke.isPending && revoke.variables === session.id}>
            退出设备
          </Button>
        </Popconfirm>
      ),
    },
  ];

  return (
    <Drawer
      open={Boolean(user)}
      onClose={onClose}
      width={screens.md === false ? '100%' : 760}
      title={user ? `登录设备 · ${user.name}（${user.email}）` : '登录设备'}
      extra={(
        <Space wrap>
          <Button onClick={() => void sessionsQuery.refetch()} loading={sessionsQuery.isFetching}>
            刷新
          </Button>
          <Popconfirm
            title="强制下线该用户？"
            description="将撤销该用户所有前台和后台登录设备，并递增登录令牌版本。"
            okText="强制下线"
            cancelText="取消"
            onConfirm={() => forceLogout.mutate()}
          >
            <Button danger loading={forceLogout.isPending}>
              强制下线全部设备
            </Button>
          </Popconfirm>
        </Space>
      )}
    >
      {sessionsQuery.error ? (
        <Typography.Text type="danger">{sessionsQuery.error.message}</Typography.Text>
      ) : null}
      <Table<AdminUserSession>
        rowKey="id"
        size="small"
        loading={sessionsQuery.isLoading}
        columns={columns}
        dataSource={sessionsQuery.data?.items ?? []}
        pagination={false}
        scroll={{ x: 800 }}
        locale={{ emptyText: <Empty description="暂无有效登录设备" /> }}
      />
    </Drawer>
  );
}
