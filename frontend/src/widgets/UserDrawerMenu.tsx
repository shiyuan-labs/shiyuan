import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { clearUserSession, getUserSession, USER_SESSION_CHANGED_EVENT } from '../features/auth/authStore';
import { UserAvatar } from '../shared/ui/UserAvatar';
import { getStoredUserAvatar } from '../shared/user/avatarStorage';
import { userNavItems, adminNavItem } from './userNavItems';
import { useGlobalConfig } from '../entities/pageConfig/pageConfigHooks';
import { useBodyScrollLock } from '../shared/ui/useBodyScrollLock';

type UserDrawerMenuProps = {
  open: boolean;
  onClose: () => void;
};

export function UserDrawerMenu({ open, onClose }: UserDrawerMenuProps) {
  const config = useGlobalConfig();
  const [session, setSession] = useState(() => getUserSession());
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    function handleSessionChanged() {
      setSession(getUserSession());
    }

    window.addEventListener(USER_SESSION_CHANGED_EVENT, handleSessionChanged);
    window.addEventListener('storage', handleSessionChanged);

    return () => {
      window.removeEventListener(USER_SESSION_CHANGED_EVENT, handleSessionChanged);
      window.removeEventListener('storage', handleSessionChanged);
    };
  }, []);

  useBodyScrollLock(open);

  if (!open) {
    return null;
  }

  function handleLogout() {
    clearUserSession();
    onClose();
    // Force redirect to home when on protected pages
    const protectedPaths = ['/dashboard', '/orders', '/recharge'];
    if (protectedPaths.some((p) => location.pathname.startsWith(p))) {
      navigate('/', { replace: true });
    }
  }

  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label="用户菜单">
      <button className="drawer__backdrop" type="button" aria-label="关闭菜单" onClick={onClose} />
      <aside className="drawer__panel">
        <div className="drawer__header">
          <strong>{config.drawerBrandName}</strong>
          <button type="button" onClick={onClose} aria-label="关闭用户菜单">
            {config.drawerCloseText}
          </button>
        </div>
        {session ? (
          <div className="drawer__profile">
            <UserAvatar
              name={session.user.name}
              avatarUrl={session.user.avatarUrl || getStoredUserAvatar(session.user.id)}
              level={session.user.level}
              frameKey={session.user.avatarFrameKey}
              isVip={session.user.isVip}
            />
            <strong>{session.user.name}</strong>
          </div>
        ) : null}
        <nav aria-label="用户抽屉导航" className="drawer__nav">
          {userNavItems.map((item) => (
            <Link key={item.to} to={item.to} onClick={onClose} className="drawer__link">
              {item.label}
            </Link>
          ))}
          {session?.user.role === 'Admin' && (
            <Link to={adminNavItem.to} onClick={onClose} className="drawer__link drawer__link--admin">
              {adminNavItem.label}
            </Link>
          )}
        </nav>
        {session ? (
          <button type="button" onClick={handleLogout} className="drawer__login">
            {config.drawerLogoutText}
          </button>
        ) : (
          <Link to="/login" onClick={onClose} className="drawer__login">
            {config.drawerLoginText}
          </Link>
        )}
      </aside>
    </div>
  );
}
