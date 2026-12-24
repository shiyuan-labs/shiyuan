import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { UserNotice } from '../../entities/order/types';
import { fetchNoticeCenter, markAllNoticesRead, markNoticeRead } from '../../entities/order/api';
import { getUserSession, NOTICE_REFRESH_EVENT } from '../../features/auth/authStore';
import { env } from '../../shared/config/env';
import { Icon } from '../../shared/ui/Icon';
import { formatDateTime } from '../../shared/format/date';
import './NoticePopup.css';

type NoticePopupProps = {
  open: boolean;
  onClose: () => void;
};

type NoticeTab = 'system' | 'announcement' | 'admin';

const TAB_LABELS: Record<NoticeTab, string> = {
  system: '系统消息',
  announcement: '公告',
  admin: '后台管理',
};

const ADMIN_BASE_TABS: NoticeTab[] = ['system', 'announcement', 'admin'];

function noticeTypeLabel(notice: UserNotice) {
  if (notice.targetScope === 'Admin') return '后台管理';
  return notice.kind === 'announcement' ? '公告' : '系统消息';
}

function noticeLink(notice: UserNotice) {
  if (notice.targetScope === 'Admin' && notice.linkUrl?.startsWith('/')) {
    return `${env.adminBaseUrl}${notice.linkUrl}`;
  }
  return notice.linkUrl;
}

function isExternal(url?: string) {
  return Boolean(url && /^https?:\/\//i.test(url));
}

export function NoticePopup({ open, onClose }: NoticePopupProps) {
  const location = useLocation();
  const sessionRole = getUserSession()?.user.role;
  const [notices, setNotices] = useState<UserNotice[]>([]);
  const [serverIsAdmin, setServerIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [selectedNotice, setSelectedNotice] = useState<UserNotice | null>(null);
  const [tab, setTab] = useState<NoticeTab>('system');

  useEffect(() => {
    if (!open) return;
    let active = true;
    const load = (showLoading: boolean) => {
      if (showLoading) setLoading(true);
      fetchNoticeCenter()
        .then((payload) => {
          if (!active) return;
          setServerIsAdmin(payload.isAdmin);
          setNotices(payload.items);
          setSelectedNotice((current) => current ? payload.items.find((notice) => notice.id === current.id) ?? current : null);
        })
        .catch(() => {})
        .finally(() => {
          if (active && showLoading) setLoading(false);
        });
    };
    setSelectedNotice(null);
    load(true);
    return () => {
      active = false;
    };
  }, [open, location.pathname]);

  const isAdmin = serverIsAdmin || sessionRole === 'Admin';

  const tabNotices = useMemo(
    () => notices.filter((notice) => {
      if (tab === 'admin') return notice.targetScope === 'Admin';
      if (notice.targetScope === 'Admin') return false;
      return (notice.kind ?? 'system') === tab;
    }),
    [notices, tab],
  );
  const unreadInTab = tabNotices.filter((notice) => !notice.read).length;

  async function handleNoticeClick(notice: UserNotice) {
    if (!notice.read) {
      try {
        await markNoticeRead(notice.id);
        setNotices((prev) => prev.map((n) => (n.id === notice.id ? { ...n, read: true } : n)));
        window.dispatchEvent(new CustomEvent(NOTICE_REFRESH_EVENT));
      } catch {}
    }
    setSelectedNotice(notice);
  }

  async function handleMarkAll() {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNoticesRead(tab);
      setNotices((prev) => prev.map((notice) => (tab === 'admin' ? notice.targetScope === 'Admin' : notice.targetScope !== 'Admin' && (notice.kind ?? 'system') === tab) ? { ...notice, read: true } : notice));
      window.dispatchEvent(new CustomEvent(NOTICE_REFRESH_EVENT));
    } catch {}
    finally {
      setMarkingAll(false);
    }
  }

  function switchTab(next: NoticeTab) {
    setTab(next);
    setSelectedNotice(null);
  }

  if (!open) return null;

  return (
    <div className="notice-popup" role="dialog" aria-modal="true" aria-label="通知中心">
      <button className="notice-popup__backdrop" type="button" aria-label="关闭通知" onClick={onClose} />
      <section className="notice-popup__card">
        <header className="notice-popup__header">
          {selectedNotice ? (
            <button
              className="notice-popup__text-button"
              type="button"
              onClick={() => setSelectedNotice(null)}
              aria-label="返回通知列表"
            >
              <Icon name="back" size={18} />
              返回
            </button>
          ) : (
            <h2>通知中心</h2>
          )}
          <div className="notice-popup__header-actions">
            {!selectedNotice && unreadInTab > 0 ? (
              <button
                className="notice-popup__text-button"
                type="button"
                onClick={() => void handleMarkAll()}
                disabled={markingAll}
              >
                {markingAll ? '处理中…' : '全部已读'}
              </button>
            ) : null}
            <button
              className="notice-popup__icon-button"
              type="button"
              onClick={onClose}
              aria-label="关闭通知"
            >
              <Icon name="close" size={20} />
            </button>
          </div>
        </header>

        {!selectedNotice ? (
          <div className="notice-popup__tabs" role="tablist" aria-label="通知类型">
            {(isAdmin ? ADMIN_BASE_TABS : ADMIN_BASE_TABS.filter((item) => item !== 'admin')).map((kind) => {
              const items = notices.filter((notice) => kind === 'admin'
                ? notice.targetScope === 'Admin'
                : notice.targetScope !== 'Admin' && (notice.kind ?? 'system') === kind);
              const unread = items.filter((notice) => !notice.read).length;
              return (
                <button
                  key={kind}
                  role="tab"
                  type="button"
                  aria-selected={tab === kind}
                  className={`notice-popup__tab${tab === kind ? ' notice-popup__tab--active' : ''}`}
                  onClick={() => switchTab(kind)}
                >
                  {TAB_LABELS[kind]}
                  <span>{unread > 0 ? unread : items.length}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="notice-popup__list">
          {selectedNotice ? (
            <article className="notice-popup__detail">
              <div className="notice-popup__detail-meta">
                <span>{noticeTypeLabel(selectedNotice)}</span>
                {selectedNotice.badge ? <span>{selectedNotice.badge}</span> : null}
                {selectedNotice.targetScope === 'Admin' ? (
                  <span className={`notice-popup__processing-tag${selectedNotice.processingStatus === 'Processed' ? ' notice-popup__processing-tag--done' : ''}`}>
                    {selectedNotice.processingStatus === 'Processed' ? '已处理' : '未处理'}
                  </span>
                ) : null}
                {selectedNotice.createdAt ? <time className="notice-popup__time">{formatDateTime(selectedNotice.createdAt)}</time> : null}
              </div>
              <h3>{selectedNotice.title}</h3>
              <p>{selectedNotice.content || '暂无详细内容'}</p>
              {selectedNotice.targetScope === 'Admin' ? (
                <dl className="notice-popup__processing">
                  <div><dt>处理状态</dt><dd>{selectedNotice.processingStatus === 'Processed' ? '已处理' : '未处理'}</dd></div>
                  <div><dt>处理人</dt><dd>{selectedNotice.processedBy || '待分配'}</dd></div>
                  <div><dt>处理结果</dt><dd>{selectedNotice.processResult || '等待后台处理'}</dd></div>
                  <div><dt>处理时间</dt><dd>{selectedNotice.processedAt ? formatDateTime(selectedNotice.processedAt) : '—'}</dd></div>
                </dl>
              ) : null}
              {noticeLink(selectedNotice) ? (
                isExternal(noticeLink(selectedNotice)) ? (
                  <a className="notice-popup__detail-link" href={noticeLink(selectedNotice)} target="_blank" rel="nofollow sponsored noreferrer">
                    {selectedNotice.targetScope === 'Admin' ? '前往后台处理' : '查看详情'}<Icon name="arrow-right" size={14} />
                  </a>
                ) : (
                  <Link className="notice-popup__detail-link" to={noticeLink(selectedNotice) ?? '/'} onClick={onClose}>
                    查看详情<Icon name="arrow-right" size={14} />
                  </Link>
                )
              ) : null}
            </article>
          ) : loading ? (
            <p className="notice-popup__empty">加载中…</p>
          ) : tabNotices.length === 0 ? (
            <p className="notice-popup__empty">{tab === 'system' ? '暂无系统消息' : tab === 'admin' ? '暂无后台管理消息' : '暂无公告'}</p>
          ) : (
            tabNotices.map((notice) => (
              <button
                key={notice.id}
                type="button"
                className={`notice-popup__item${!notice.read ? ' notice-popup__item--unread' : ''}`}
                aria-label={!notice.read ? `未读${noticeTypeLabel(notice)}：${notice.title}` : notice.title}
                onClick={() => void handleNoticeClick(notice)}
              >
                <span className="notice-popup__item-title">{notice.title}</span>
                {notice.badge ? <span className="notice-popup__item-badge">{notice.badge}</span> : null}
                {notice.targetScope === 'Admin' ? (
                  <span className={`notice-popup__item-status${notice.processingStatus === 'Processed' ? ' notice-popup__item-status--done' : ''}`}>
                    {notice.processingStatus === 'Processed' ? '已处理' : '未处理'}
                  </span>
                ) : null}
                {notice.createdAt ? <span className="notice-popup__time">{formatDateTime(notice.createdAt)}</span> : null}
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
