import { Link, useLocation } from 'react-router-dom';
import { Icon, type IconName } from '../shared/ui/Icon';

type NavItem = {
  to: string;
  label: string;
  icon: IconName;
};

const items: NavItem[] = [
  { to: '/', label: '首页', icon: 'home' },
  { to: '/favorites', label: '收藏', icon: 'heart' },
  { to: '/library', label: '已购', icon: 'receipt' },
  { to: '/dashboard', label: '我的', icon: 'user' },
];

export function BottomNav() {
  const { pathname } = useLocation();
  const isResourceDetail = /^\/resources\/[^/]+$/.test(pathname);
  const favoritesActive = pathname.startsWith('/favorites');
  const libraryActive = pathname.startsWith('/library');
  const homeActive = pathname === '/' || pathname.startsWith('/resources');
  const myActive = pathname.startsWith('/dashboard');

  if (isResourceDetail) {
    return null;
  }

  function isActive(item: NavItem) {
    if (item.label === '首页') return homeActive;
    if (item.label === '收藏') return favoritesActive;
    if (item.label === '已购') return libraryActive;
    return myActive;
  }

  return (
    <nav aria-label="用户底部导航" className="bottom-nav">
      {items.map((item) => {
        const active = isActive(item);
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            className={`bottom-nav__link${active ? ' bottom-nav__link--active' : ''}`}
          >
            <Icon name={item.icon} size={20} className="bottom-nav__icon" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
