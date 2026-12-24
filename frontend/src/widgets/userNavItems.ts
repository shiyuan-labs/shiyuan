export const userNavItems = [
  { label: '首页', to: '/' },
  { label: '资源商城', to: '/resources' },
  { label: '组合包', to: '/bundles' },
  { label: '会员中心', to: '/vip' },
  { label: '教程资讯', to: '/articles' },
  { label: '专题页', to: '/topics' },
  { label: '资源问答', to: '/qa' },
  { label: '个人中心', to: '/dashboard' },
] as const;

/** 管理员入口，仅 Admin 角色可见 */
export const adminNavItem = { label: '后台管理', to: '/admin' } as const;
