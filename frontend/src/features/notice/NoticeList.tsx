import { useState } from 'react';
import type { UserNotice } from '../../entities/order/types';
import { Button } from '../../shared/ui/Button';
import { formatDateTime } from '../../shared/format/date';

type NoticeListProps = {
  notices: UserNotice[];
  onMarkRead: (id: number) => Promise<boolean | void> | boolean | void;
};

export function NoticeList({ notices, onMarkRead }: NoticeListProps) {
  const [items, setItems] = useState(notices);
  const [submittingId, setSubmittingId] = useState<number | null>(null);

  const readOverrides = items.reduce<Record<number, boolean>>((result, item) => {
    if (item.read) {
      result[item.id] = true;
    }
    return result;
  }, {});
  const visibleItems = notices.map((notice) => ({ ...notice, read: readOverrides[notice.id] ?? notice.read }));

  async function handleMarkRead(notice: UserNotice) {
    if (notice.read || submittingId === notice.id) {
      return;
    }

    setSubmittingId(notice.id);
    try {
      const marked = await onMarkRead(notice.id);
      if (marked !== false) {
        setItems((current) => current.map((item) => (item.id === notice.id ? { ...item, read: true } : item)));
      }
    } finally {
      setSubmittingId(null);
    }
  }

  if (visibleItems.length === 0) {
    return <p className="dashboard-page__empty">暂无消息</p>;
  }

  return (
    <div className="dashboard-page__list" role="list" aria-label="消息列表">
      {visibleItems.map((notice) => (
        <article className="dashboard-page__item" key={notice.id} role="listitem">
          <div className="dashboard-page__item-main">
            <h3>{notice.title}</h3>
            {notice.content ? <p>{notice.content}</p> : null}
            {notice.createdAt ? <small>{formatDateTime(notice.createdAt)}</small> : null}
          </div>
          <div className="dashboard-page__item-action">
            <span className={notice.read ? 'dashboard-page__badge' : 'dashboard-page__badge dashboard-page__badge--warning'}>
              {notice.read ? '已读' : '未读'}
            </span>
            {!notice.read ? (
              <Button variant="secondary" type="button" disabled={submittingId === notice.id} onClick={() => handleMarkRead(notice)}>
                标记已读 {notice.title}
              </Button>
            ) : null}
          </div>
        </article>
      ))}
    </div>
  );
}
