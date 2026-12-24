import {
  AccountBookOutlined,
  ApartmentOutlined,
  AppstoreOutlined,
  AuditOutlined,
  IdcardOutlined,
  SyncOutlined,
  ClusterOutlined,
  ControlOutlined,
  ProfileOutlined,
  SafetyCertificateOutlined,
  CrownOutlined,
  CustomerServiceOutlined,
  DashboardOutlined,
  CreditCardOutlined,
  GiftOutlined,
  FileTextOutlined,
  MailOutlined,
  NotificationOutlined,
  PlaySquareOutlined,
  SettingOutlined,
  PictureOutlined,
  QuestionCircleOutlined,
  CommentOutlined,
  SafetyOutlined,
  LogoutOutlined,
  RollbackOutlined,
  ShoppingCartOutlined,
  TagsOutlined,
  TeamOutlined,
  MenuOutlined,
} from '@ant-design/icons';
import { Avatar, Breadcrumb, Button, Drawer, Dropdown, Grid, Layout, Menu, Space, Typography } from 'antd';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ADMIN_SESSION_CHANGED_EVENT, apiRequest, clearAdminSession, getAdminSession, refreshAdminSession, saveAdminSession } from '../api/client';
import type { AdminSessionUser } from '../api/types';
import { AdminNoticeBell } from '../components/AdminNoticeBell';

const { Header, Sider, Content } = Layout;

type AdminMenuEntry = {
  key: string;
  label: string;
  icon?: ReactNode;
  permission?: string;
  children?: AdminMenuEntry[];
};

const menuTree: AdminMenuEntry[] = [
  { key: '/', icon: <DashboardOutlined />, label: '概览', permission: 'admin.access' },
  {
    key: 'group-trade',
    icon: <AccountBookOutlined />,
    label: '交易与财务',
    children: [
      { key: '/orders', icon: <ShoppingCartOutlined />, label: '订单', permission: 'orders' },
      { key: '/refunds', icon: <RollbackOutlined />, label: '退款', permission: 'refunds' },
      { key: '/delivery-grants', icon: <SyncOutlined />, label: '交付补发', permission: 'orders' },
      { key: '/delivery-open-logs', icon: <SyncOutlined />, label: '打开历史', permission: 'orders' },
      { key: '/finance', icon: <AccountBookOutlined />, label: '财务与对账', permission: 'financeReports' },
      { key: '/wallet-transactions', icon: <AccountBookOutlined />, label: '钱包流水', permission: 'financeReports' },
      { key: '/payment-attempts', icon: <CreditCardOutlined />, label: '支付尝试', permission: 'financeReports' },
    ],
  },
  {
    key: 'group-catalog',
    icon: <AppstoreOutlined />,
    label: '商品与营销',
    children: [
      { key: '/resources', icon: <AppstoreOutlined />, label: '资源', permission: 'resources' },
      { key: '/categories', icon: <TagsOutlined />, label: '分类', permission: 'categories' },
      { key: '/bundles', icon: <GiftOutlined />, label: '组合包', permission: 'bundles' },
      { key: '/membership', icon: <CrownOutlined />, label: '会员套餐', permission: 'membership' },
      { key: '/membership-subscriptions', icon: <IdcardOutlined />, label: '会员订阅', permission: 'membership' },
      { key: '/coupons', icon: <TagsOutlined />, label: '优惠券', permission: 'coupons' },
      { key: '/campaigns', icon: <PlaySquareOutlined />, label: '活动', permission: 'campaigns' },
      { key: '/banners', icon: <PictureOutlined />, label: '轮播图', permission: 'banners' },
      { key: '/media-assets', icon: <PictureOutlined />, label: '素材库', permission: 'assets' },
    ],
  },
  {
    key: 'group-content',
    icon: <FileTextOutlined />,
    label: '内容与审核',
    children: [
      { key: '/articles', icon: <FileTextOutlined />, label: '文章', permission: 'blog' },
      { key: '/topics', icon: <FileTextOutlined />, label: '专题', permission: 'topics' },
      { key: '/notices', icon: <NotificationOutlined />, label: '公告', permission: 'notices' },
      { key: '/questions', icon: <QuestionCircleOutlined />, label: '问答', permission: 'qa' },
      { key: '/comments', icon: <CommentOutlined />, label: '评论', permission: 'comments' },
      { key: '/avatar-reviews', icon: <SafetyOutlined />, label: '头像审核', permission: 'moderation' },
      { key: '/unban-appeals', icon: <SafetyOutlined />, label: '解封申请', permission: 'moderation' },
    ],
  },
  {
    key: 'group-users',
    icon: <TeamOutlined />,
    label: '用户与权限',
    children: [
      { key: '/users', icon: <TeamOutlined />, label: '用户', permission: 'users' },
      { key: '/tickets', icon: <CustomerServiceOutlined />, label: '工单', permission: 'tickets' },
      { key: '/organizations', icon: <ApartmentOutlined />, label: '组织与部门', permission: 'organizations' },
      { key: '/admin-roles', icon: <SafetyCertificateOutlined />, label: '管理员岗位', permission: 'adminRoles' },
      { key: '/login-security', icon: <ControlOutlined />, label: '登录安全', permission: 'loginSecurity' },
    ],
  },
  {
    key: 'group-operations',
    icon: <ClusterOutlined />,
    label: '运营与分析',
    children: [
      { key: '/operations-center', icon: <ClusterOutlined />, label: '运营中心', permission: 'operationsCenter' },
      { key: '/audit-risk', icon: <AuditOutlined />, label: '审计与风控', permission: 'auditRisk' },
    ],
  },
  {
    key: 'group-system',
    icon: <SettingOutlined />,
    label: '系统设置',
    children: [
      { key: '/site-settings', icon: <SettingOutlined />, label: '站点设置', permission: 'seo' },
      { key: '/page-configs', icon: <ProfileOutlined />, label: '页面文案', permission: 'seo' },
      { key: '/payment-channels', icon: <CreditCardOutlined />, label: '支付通道', permission: 'payment' },
      { key: '/recharge-packages', icon: <GiftOutlined />, label: '充值套餐', permission: 'payment' },
      { key: '/email-relays', icon: <MailOutlined />, label: '邮箱中继', permission: 'emailRelays' },
    ],
  },
];

const breadcrumbNames: Record<string, string> = {
  '/': '概览',
  '/orders': '订单管理',
  '/refunds': '退款管理',
  '/resources': '资源管理',
  '/categories': '分类管理',
  '/bundles': '组合包管理',
  '/membership': '会员套餐',
  '/membership-subscriptions': '会员订阅',
  '/coupons': '优惠券管理',
  '/banners': '轮播图管理',
  '/articles': '文章管理',
  '/topics': '专题管理',
  '/notices': '公告管理',
  '/questions': '问答管理',
  '/comments': '评论治理',
  '/avatar-reviews': '头像审核',
  '/unban-appeals': '解封申请',
  '/campaigns': '活动管理',
  '/media-assets': '素材库',
  '/payment-channels': '支付通道',
  '/recharge-packages': '充值套餐',
  '/site-settings': '站点设置',
  '/page-configs': '页面文案',
  '/organizations': '组织与部门',
  '/admin-roles': '管理员岗位',
  '/login-security': '登录安全',
  '/email-relays': '邮箱中继',
  '/finance': '财务与对账',
  '/wallet-transactions': '钱包流水',
  '/payment-attempts': '支付尝试',
  '/delivery-grants': '交付补发',
  '/delivery-open-logs': '交付打开历史',
  '/audit-risk': '审计与风控',
  '/operations-center': '运营中心',
  '/users': '用户管理',
  '/tickets': '工单管理',
};

function filterMenu(entries: AdminMenuEntry[], permissions: Set<string>): AdminMenuEntry[] {
  return entries
    .map((entry) => {
      if (entry.children) {
        const children = filterMenu(entry.children, permissions);
        return children.length ? { ...entry, children } : null;
      }
      return permissions.size === 0 || (entry.permission && permissions.has(entry.permission)) ? entry : null;
    })
    .filter((entry): entry is AdminMenuEntry => Boolean(entry));
}

function toMenuItems(entries: AdminMenuEntry[]): NonNullable<Parameters<typeof Menu>[0]['items']> {
  return entries.map((entry) => ({
    key: entry.key,
    icon: entry.icon,
    label: entry.label,
    children: entry.children ? toMenuItems(entry.children) : undefined,
  }));
}

function findGroupKey(pathname: string) {
  return menuTree.find((group) => group.children?.some((child) => child.key === pathname))?.key;
}

function findGroupLabel(pathname: string) {
  return menuTree.find((group) => group.children?.some((child) => child.key === pathname))?.label;
}

function allLeafKeys(entries: AdminMenuEntry[]): string[] {
  return entries.flatMap((entry) => entry.children ? allLeafKeys(entry.children) : [entry.key]);
}

export function AdminShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState(() => getAdminSession());
  const screens = Grid.useBreakpoint();
  const isMobile = screens.lg === false;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const permissions = new Set(session?.user.menuPermissions ?? []);
  const visibleMenu = useMemo(() => filterMenu(menuTree, permissions), [permissions]);
  const leafKeys = useMemo(() => new Set(allLeafKeys(visibleMenu)), [visibleMenu]);
  const selectedKey = leafKeys.has(location.pathname) ? location.pathname : '/';
  const activeGroup = findGroupKey(selectedKey);
  const [openKeys, setOpenKeys] = useState<string[]>(activeGroup ? [activeGroup] : []);

  useEffect(() => {
    const sync = () => setSession(getAdminSession());
    window.addEventListener('storage', sync);
    window.addEventListener(ADMIN_SESSION_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(ADMIN_SESSION_CHANGED_EVENT, sync);
    };
  }, []);

  useEffect(() => {
    if (activeGroup) {
      setOpenKeys((current) => current.includes(activeGroup) ? current : [...current, activeGroup]);
    }
    setMobileMenuOpen(false);
  }, [activeGroup, location.pathname]);

  useEffect(() => {
    if (!session?.user) return;
    let active = true;
    apiRequest<AdminSessionUser>('/admin/session')
      .then((profile) => {
        if (!active) return;
        setSession((current) => {
          if (!current) return current;
          const next = {
            ...current,
            user: {
              ...current.user,
              ...profile,
              menuPermissions: profile.menuPermissions ?? current.user.menuPermissions ?? [],
            },
          };
          saveAdminSession(next);
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [session?.user.id]);

  useEffect(() => {
    if (!session?.user) return;
    let timer: number | null = null;
    let stopped = false;

    function clearTimer() {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    }

    function schedule() {
      clearTimer();
      if (stopped) return;
      const expiresAt = getAdminSession()?.expiresAt;
      const delay = expiresAt
        ? Math.max(30_000, expiresAt - Date.now() - 5 * 60 * 1000 + Math.random() * 30_000)
        : 20 * 60 * 1000;
      timer = window.setTimeout(() => { void run(); }, delay);
    }

    async function run() {
      if (stopped) return;
      const result = await refreshAdminSession();
      if (stopped) return;
      if (result.ok) {
        schedule();
        return;
      }
      if (result.status === 401 || result.status === 403) {
        clearAdminSession();
        return;
      }
      timer = window.setTimeout(() => { void run(); }, 60_000);
    }

    function handleVisibility() {
      if (document.visibilityState !== 'visible') return;
      const expiresAt = getAdminSession()?.expiresAt;
      if (!expiresAt || expiresAt - Date.now() <= 5 * 60 * 1000) {
        void run();
      } else {
        schedule();
      }
    }

    schedule();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      stopped = true;
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [session?.user.id, session?.expiresAt]);

  const logout = () => {
    clearAdminSession();
    navigate('/login', { replace: true });
  };

  const menu = (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={[selectedKey]}
      openKeys={openKeys}
      onOpenChange={(keys) => setOpenKeys(keys as string[])}
      items={toMenuItems(visibleMenu)}
      onClick={({ key }) => {
        if (key.startsWith('group-')) return;
        navigate(key);
        setMobileMenuOpen(false);
      }}
    />
  );

  const brand = (
    <div className="admin-brand">
      <img className="admin-brand__mark" src="/favicon.svg" alt="" />
      <div>
        <strong>拾源</strong>
        <small>Admin</small>
      </div>
    </div>
  );

  return (
    <Layout className="admin-shell">
      <Sider width={224} className="admin-sider" theme="dark">
        {brand}
        <div className="admin-sider__menu">{menu}</div>
        <div className="admin-sider-note">拾源运营后台 · 移动端可用</div>
      </Sider>

      <Drawer
        open={isMobile && mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        placement="left"
        width={280}
        className="admin-mobile-drawer"
        styles={{ body: { padding: 0, background: '#001529' } }}
      >
        {brand}
        <div className="admin-drawer__menu">{menu}</div>
      </Drawer>

      <Layout>
        <Header className="admin-header">
          <div className="admin-header__left">
            <Button
              type="text"
              className="admin-menu-toggle"
              aria-label="打开管理菜单"
              icon={<MenuOutlined />}
              onClick={() => setMobileMenuOpen(true)}
            />
            <div className="admin-header__titles">
              <Typography.Text type="secondary" className="admin-header__eyebrow">
                管理后台
              </Typography.Text>
              <Breadcrumb
                items={isMobile
                  ? [{ title: breadcrumbNames[selectedKey] ?? '概览' }]
                  : [
                      { title: '拾源' },
                      ...(findGroupLabel(selectedKey) ? [{ title: findGroupLabel(selectedKey) }] : []),
                      { title: breadcrumbNames[selectedKey] ?? '概览' },
                    ]}
              />
            </div>
          </div>
          <Space size={10} className="admin-header__actions">
            <AdminNoticeBell />
            <Typography.Text type="secondary" className="admin-header__user">{session?.user.name}</Typography.Text>
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'logout',
                    icon: <LogoutOutlined />,
                    label: '退出登录',
                    onClick: logout,
                  },
                ],
              }}
            >
              <Button type="text" className="admin-user-button">
                <Avatar size={30} style={{ background: '#e11d2e' }}>
                  {session?.user.name?.slice(0, 1) ?? 'A'}
                </Avatar>
              </Button>
            </Dropdown>
          </Space>
        </Header>
        <Content className="admin-content">
          <div className="admin-mobile-table-hint">表格可左右滑动查看完整内容</div>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
