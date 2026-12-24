import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { getUserSession, NOTICE_REFRESH_EVENT, USER_SESSION_CHANGED_EVENT } from '../features/auth/authStore';
import { SessionExpiryNotice } from '../features/auth/SessionExpiryNotice';
import { UserAvatar } from '../shared/ui/UserAvatar';
import { Icon } from '../shared/ui/Icon';
import { getStoredUserAvatar } from '../shared/user/avatarStorage';
import { fetchUserNotices } from '../entities/order/api';
import type { UserNotice } from '../entities/order/types';
import { useSiteSettings } from '../entities/seo/api';
import { useTheme } from '../shared/theme/useTheme';
import { BottomNav } from './BottomNav';
import { NoticePopup } from '../features/notice/NoticePopup';
import { AnnouncementPopup } from '../features/notice/AnnouncementPopup';
import { SearchOverlay } from './SearchOverlay';
import { SeoHead } from '../shared/seo/SeoHead';

const DESKTOP_NAV = [
  { to: '/', label: '首页' },
  { to: '/resources', label: '货源' },
  { to: '/bundles', label: '组合包' },
  { to: '/vip', label: '会员' },
  { to: '/articles', label: '教程' },
  { to: '/topics', label: '专题' },
  { to: '/qa', label: '问答' },
] as const;

function isDesktopNavActive(pathname: string, to: string) {
  if (to === '/') return pathname === '/';
  if (to === '/resources') return pathname === '/resources' || pathname === '/search' || pathname.startsWith('/resources/');
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function MobileLayout() {
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [session, setSession] = useState(() => getUserSession());
  const [unreadCount, setUnreadCount] = useState(0);
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const location = useLocation();
  const isHome = location.pathname === '/';
  const isResourceDetail = location.pathname.startsWith('/resources/');
  const siteSettings = useSiteSettings();
  const brandName = siteSettings?.logoText?.trim() || siteSettings?.siteName?.trim() || '拾源';
  const scrollPositionsRef = useRef<Record<string, number>>({});
  const currentKeyRef = useRef(location.key);
  const currentPathnameRef = useRef(location.pathname);
  // 所有带返回按钮的子页面统一使用宽画布，避免从首页进入后横向布局跳变。
  const isWidePage = true;
  const hideBottomNav = location.pathname.startsWith('/orders/') || location.pathname.startsWith('/activities/')
    || location.pathname.startsWith('/bundles/')
    || isResourceDetail
    || location.pathname === '/login'
    || location.pathname === '/forgot-password'
    || location.pathname === '/account/change-password'
    || location.pathname === '/account/deactivate';
  const { theme, toggleTheme } = useTheme();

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

  useEffect(() => {
    if (!session) {
      setUnreadCount(0);
      return;
    }

    let active = true;
    const poll = () => {
      if (!active) return;
      fetchUserNotices()
        .then((notices: UserNotice[]) => {
          if (active) setUnreadCount(notices.filter((n) => !n.read).length);
        })
        .catch(() => {});
    };
    poll();
    const interval = setInterval(poll, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [session]);

  useEffect(() => {
    if (!session) return;
    const refresh = () => {
      fetchUserNotices()
        .then((notices: UserNotice[]) => setUnreadCount(notices.filter((n) => !n.read).length))
        .catch(() => {});
    };
    window.addEventListener(NOTICE_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(NOTICE_REFRESH_EVENT, refresh);
  }, [session]);

  useEffect(() => {
    if (!session) return;
    // Refresh admin processing status/unread count on every route change, so a
    // task handled in another tab is visible the next time the user navigates.
    window.dispatchEvent(new Event(NOTICE_REFRESH_EVENT));
  }, [location.pathname, session]);

  function handleBrandClick() {
    if (location.pathname !== '/') {
      navigate('/');
    }
    window.scrollTo({ top: 0 });
  }

  function handleBack() {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate('/');
  }

  useEffect(() => {
    const saveScroll = () => {
      scrollPositionsRef.current[currentKeyRef.current] = window.scrollY;
    };
    window.addEventListener('scroll', saveScroll, { passive: true });
    return () => window.removeEventListener('scroll', saveScroll);
  }, []);

  useEffect(() => {
    // 记住离开页面的滚动位置；返回（POP）时恢复，前进时回到顶部。
    const previousKey = currentKeyRef.current;
    const previousPathname = currentPathnameRef.current;
    if (previousKey) scrollPositionsRef.current[previousKey] = window.scrollY;
    currentKeyRef.current = location.key;
    currentPathnameRef.current = location.pathname;

    // Tab switches only change the query string on the same page. Keep the
    // current scroll position instead of jumping back to the top.
    if (previousPathname === location.pathname) return;

    if (navigationType !== 'POP') {
      window.scrollTo(0, 0);
      return;
    }

    const target = scrollPositionsRef.current[location.key] ?? 0;
    if (target <= 0) return;

    let cancelled = false;
    let attempts = 0;
    let timer = 0;
    const restore = () => {
      if (cancelled) return;
      window.scrollTo(0, target);
      attempts += 1;
      if (attempts < 6) timer = window.setTimeout(restore, 60);
    };
    restore();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [location.key, location.pathname, navigationType]);

  useEffect(() => {
    const isMobile = () => window.matchMedia?.('(hover: none), (pointer: coarse), (max-width: 720px)').matches ?? false;
    const isEditable = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));

    const blockContextMenu = (event: MouseEvent) => {
      if (isMobile() && !isEditable(event.target)) event.preventDefault();
    };
    const blockSelection = (event: Event) => {
      if (isMobile() && !isEditable(event.target)) event.preventDefault();
    };
    const blockCopy = (event: ClipboardEvent) => {
      if (isMobile() && !isEditable(event.target)) event.preventDefault();
    };
    const blockImageDrag = (event: DragEvent) => {
      if (isMobile() && event.target instanceof HTMLImageElement) event.preventDefault();
    };

    document.addEventListener('contextmenu', blockContextMenu);
    document.addEventListener('selectstart', blockSelection);
    document.addEventListener('copy', blockCopy);
    document.addEventListener('dragstart', blockImageDrag);
    return () => {
      document.removeEventListener('contextmenu', blockContextMenu);
      document.removeEventListener('selectstart', blockSelection);
      document.removeEventListener('copy', blockCopy);
      document.removeEventListener('dragstart', blockImageDrag);
    };
  }, []);

  return (
    <div className={`mobile-shell${isWidePage ? ' mobile-shell--wide' : ''}${hideBottomNav ? ' mobile-shell--no-nav' : ''}`}>
      <SeoHead />
      <header className="mobile-shell__topbar">
        {isHome ? (
          <Link to="/" className="mobile-shell__brand" onClick={handleBrandClick}>
            {brandName}
            <span className="brand-dot" aria-hidden="true" />
          </Link>
        ) : (
          <>
            <button
              type="button"
              className="mobile-shell__icon-button"
              onClick={handleBack}
              aria-label="返回"
            >
              <Icon name="back" size={20} />
            </button>
            <Link to="/" className="mobile-shell__brand" onClick={handleBrandClick}>
              {brandName}
              <span className="brand-dot" aria-hidden="true" />
            </Link>
          </>
        )}

        <nav className="mobile-shell__desktop-nav" aria-label="主导航">
          {DESKTOP_NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`mobile-shell__desktop-link${isDesktopNavActive(location.pathname, item.to) ? ' mobile-shell__desktop-link--active' : ''}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="mobile-shell__actions">
          <button
            type="button"
            className="mobile-shell__icon-button"
            onClick={toggleTheme}
            aria-label="切换主题"
          >
            <Icon name={theme === 'paper' ? 'moon' : 'sun'} size={20} />
          </button>
          <button
            type="button"
            className="mobile-shell__icon-button"
            onClick={() => setSearchOpen(true)}
            aria-label="搜索"
          >
            <Icon name="search" size={20} />
          </button>

          {session ? (
            <>
              <button
                type="button"
                className="mobile-shell__icon-button mobile-shell__icon-button--badge"
                onClick={() => setNoticeOpen(true)}
                aria-label={`通知${unreadCount > 0 ? `，${unreadCount}条未读` : ''}`}
              >
                <Icon name="bell" size={20} />
                {unreadCount > 0 ? <span className="mobile-shell__notice-dot" /> : null}
              </button>
              <Link
                to="/dashboard"
                className="mobile-shell__login mobile-shell__avatar"
                aria-label={`进入个人中心，${session.user.name}`}
              >
                <UserAvatar
                  name={session.user.name}
                  avatarUrl={session.user.avatarUrl || getStoredUserAvatar(session.user.id)}
                  className="mobile-shell__avatar-initials"
                  level={session.user.level}
                  frameKey={session.user.avatarFrameKey}
                  isVip={session.user.isVip}
                />
              </Link>
            </>
          ) : (
            <Link to="/login" className="mobile-shell__login">
              登录
            </Link>
          )}
        </div>
      </header>

      <main className="mobile-shell__content">
        <div
          key={location.pathname}
          className={`mobile-shell__page-transition${isHome ? '' : navigationType === 'POP' ? ' mobile-shell__page-transition--back' : ' mobile-shell__page-transition--forward'}`}
        >
          <Outlet />
        </div>
      </main>

      {hideBottomNav ? null : <BottomNav />}
      {session ? <AnnouncementPopup paused={noticeOpen} /> : null}
      <NoticePopup open={noticeOpen} onClose={() => setNoticeOpen(false)} />
      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
      <SessionExpiryNotice />
    </div>
  );
}
