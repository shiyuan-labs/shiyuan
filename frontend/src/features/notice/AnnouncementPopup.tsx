import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { fetchPopupAnnouncements, markNoticeRead } from '../../entities/order/api';
import type { UserNotice } from '../../entities/order/types';
import { Icon } from '../../shared/ui/Icon';
import { formatDateTime } from '../../shared/format/date';
import { NOTICE_REFRESH_EVENT } from '../auth/authStore';
import { reopenPolicyOf, useReopenDismissal } from '../../shared/ui/useDismissal';
import { clearNoticePopupOnly, hasNoticePopupOnly, setNoticePopupOnly } from './popupState';
import './AnnouncementPopup.css';

function isExternal(url?: string) {
  return Boolean(url && /^https?:\/\//i.test(url));
}

export function AnnouncementPopup({ paused = false }: { paused?: boolean }) {
  const location = useLocation();
  const viewKey = `${location.pathname}${location.search}`;
  const [notices, setNotices] = useState<UserNotice[]>([]);
  const { isClosed, close } = useReopenDismissal(viewKey, notices, 'notice');
  const active = notices.find((notice) => !isClosed(notice));

  useEffect(() => {
    let mounted = true;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      fetchPopupAnnouncements()
        .then((items) => {
          if (mounted) setNotices(items.filter((item) => !item.read || (hasNoticePopupOnly(item.id) && reopenPolicyOf(item) !== 'never')));
        })
        .catch(() => {});
    };

    load();
    // Only refresh when the route changes or notices are explicitly marked read.
    // Do not poll while the user stays on the same page.
    const onRefresh = () => load();
    window.addEventListener(NOTICE_REFRESH_EVENT, onRefresh);
    return () => {
      mounted = false;
      window.removeEventListener(NOTICE_REFRESH_EVENT, onRefresh);
    };
  }, [viewKey]);

  if (!active || paused) return null;

  const notice = active;

  const confirm = async () => {
    const policy = reopenPolicyOf(notice);
    if (policy === 'never') clearNoticePopupOnly(notice.id);
    else setNoticePopupOnly(notice.id);
    try {
      await markNoticeRead(notice.id);
    } catch {
      // Keep the local dismissal even if the network is temporarily down.
    }
    close(notice);
    setNotices((current) => current.map((item) => (item.id === notice.id ? { ...item, read: true } : item)));
    window.dispatchEvent(new CustomEvent(NOTICE_REFRESH_EVENT));
  };

  const dismissible = notice.closeMode !== 'confirm';

  function dismiss() {
    const policy = reopenPolicyOf(notice);
    if (policy !== 'never') {
      // A re-shown popup is a popup-only reuse: mark the inbox item read so the
      // red dot clears, but keep a marker that lets the same item pop again.
      setNoticePopupOnly(notice.id);
      void markNoticeRead(notice.id)
        .then(() => window.dispatchEvent(new CustomEvent(NOTICE_REFRESH_EVENT)))
        .catch(() => {});
    }
    close(notice);
  }

  function handleCta() {
    dismiss();
  }

  const cta = notice.linkUrl ? (
    isExternal(notice.linkUrl) ? (
      <a href={notice.linkUrl} className="announcement-popup__cta" target="_blank" rel="nofollow sponsored noreferrer" onClick={handleCta}>
        {notice.linkUrl ? '查看详情' : null}<Icon name="arrow-right" size={16} />
      </a>
    ) : (
      <Link to={notice.linkUrl} className="announcement-popup__cta" onClick={handleCta}>
        查看详情<Icon name="arrow-right" size={16} />
      </Link>
    )
  ) : null;

  return (
    <div className="announcement-popup" role="dialog" aria-modal="true" aria-label="公告弹窗">
      {dismissible ? (
        <button type="button" className="announcement-popup__backdrop" aria-label="关闭公告" onClick={dismiss} />
      ) : (
        <div className="announcement-popup__backdrop announcement-popup__backdrop--static" />
      )}
      <section className={`announcement-popup__card announcement-popup__card--${(notice.level || 'Info').toLowerCase()}`}>
        <div className="announcement-popup__stripe" aria-hidden="true" />
        {dismissible ? (
          <button type="button" className="announcement-popup__close" aria-label="关闭公告" onClick={dismiss}>
            <Icon name="close" size={18} />
          </button>
        ) : null}
        <div className="announcement-popup__eyebrow">
          <span>公告</span>
          {notice.badge ? <span className="announcement-popup__badge">{notice.badge}</span> : null}
          {notice.createdAt ? <time>{formatDateTime(notice.createdAt)}</time> : null}
        </div>
        <h2>{notice.title}</h2>
        {notice.summary ? <p className="announcement-popup__summary">{notice.summary}</p> : null}
        <div className="announcement-popup__content">{notice.content || '暂无详细内容'}</div>
        {cta}
        <button type="button" className="announcement-popup__confirm" onClick={() => void confirm()}>
          {notice.confirmText || '我知道了'}
        </button>
        <small className="announcement-popup__hint">
          {dismissible
            ? '确认后标记已读；如设置了再次展示，弹窗仍会按设置出现。'
            : '点击确认后标记已读；如设置了再次展示，弹窗仍会按设置出现。'}
        </small>
      </section>
    </div>
  );
}
