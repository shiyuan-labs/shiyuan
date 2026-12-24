import { useEffect, useState, type FormEvent } from 'react';
import {
  fetchTicketDetail,
  replyTicket,
  ticketPriorityLabel,
  ticketStatusLabel,
  updateTicket,
  type Ticket,
  type TicketDetail,
  type TicketMessage,
  type TicketStatusHistory,
} from '../../entities/support/api';
import { createApiError } from '../../shared/api/http';
import { formatDateTime } from '../../shared/format/date';
import { Button } from '../../shared/ui/Button';
import { PageState } from '../../shared/ui/PageState';
import { SupportEntityLink } from '../support/SupportLink';
import './ticket-detail.css';

type TicketDetailPanelProps = {
  ticketId: number;
  onTicketChange?: (ticket: Ticket) => void;
};

function senderLabel(message: TicketMessage) {
  if (message.senderRole === 'Admin') return '客服';
  if (message.senderRole === 'System') return '系统';
  return message.senderName || '我';
}

function historyActor(history: TicketStatusHistory) {
  if (history.changedByRole === 'Admin') return '客服';
  if (history.changedByRole === 'System') return '系统';
  return history.changedByName || '用户';
}

export function TicketDetailPanel({ ticketId, onTicketChange }: TicketDetailPanelProps) {
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [editSubject, setEditSubject] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [reply, setReply] = useState('');
  const [replySending, setReplySending] = useState(false);
  const [replyError, setReplyError] = useState('');

  useEffect(() => {
    let active = true;
    setDetail(null);
    setLoading(true);
    setError('');
    setEditing(false);
    setReply('');
    setEditError('');
    setReplyError('');

    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      setLoading(false);
      setError('工单不存在');
      return () => {
        active = false;
      };
    }

    fetchTicketDetail(ticketId)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setEditSubject(data.ticket.subject);
        setEditContent(data.ticket.content ?? '');
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(createApiError(reason).message || '工单加载失败，请稍后重试');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ticketId]);

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail || editSaving) return;
    if (!editSubject.trim() || !editContent.trim()) {
      setEditError('工单主题和问题描述不能为空');
      return;
    }
    setEditSaving(true);
    setEditError('');
    try {
      const updated = await updateTicket(detail.ticket.id, { subject: editSubject.trim(), content: editContent.trim() });
      setDetail(updated);
      setEditSubject(updated.ticket.subject);
      setEditContent(updated.ticket.content ?? '');
      setEditing(false);
      onTicketChange?.(updated.ticket);
    } catch (reason: unknown) {
      setEditError(createApiError(reason).message || '保存失败，请稍后重试');
    } finally {
      setEditSaving(false);
    }
  }

  async function handleReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail || replySending) return;
    if (!reply.trim()) {
      setReplyError('请输入回复内容');
      return;
    }
    setReplySending(true);
    setReplyError('');
    try {
      const updated = await replyTicket(detail.ticket.id, reply.trim());
      setDetail(updated);
      setReply('');
      onTicketChange?.(updated.ticket);
    } catch (reason: unknown) {
      setReplyError(createApiError(reason).message || '回复失败，请稍后重试');
    } finally {
      setReplySending(false);
    }
  }

  if (loading) {
    return <PageState variant="loading" title="工单加载中" description="正在同步工单内容与沟通记录" />;
  }

  if (error || !detail) {
    return (
      <div className="ticket-detail-panel">
        <p className="ticket-detail__state" role="alert">{error || '工单不存在'}</p>
      </div>
    );
  }

  const ticket = detail.ticket;
  const statusText = ticketStatusLabel(ticket.status);
  const messages = detail.messages;
  const histories = detail.statusHistory;

  return (
    <div className="ticket-detail-panel">
      <section className="ticket-detail__card" aria-labelledby="ticket-detail-title">
        <header className="ticket-detail__head">
          <div>
            <p className="page-eyebrow">工单 #{ticket.id}{ticket.ticketNo ? ` · ${ticket.ticketNo}` : ''}</p>
            <h1 id="ticket-detail-title">{ticket.subject}</h1>
          </div>
          <div className="ticket-detail__badges">
            <span className={`ticket-detail__badge ticket-detail__badge--${ticket.status.toLowerCase()}`}>{statusText}</span>
            {ticket.priority ? <span className="ticket-detail__badge">{ticketPriorityLabel(ticket.priority)}</span> : null}
            {ticket.category ? <span className="ticket-detail__badge">{ticket.category}</span> : null}
          </div>
        </header>

        <div className="ticket-detail__meta">
          <span>创建：{formatDateTime(ticket.createdAt)}</span>
          <span>更新：{formatDateTime(ticket.updatedAt)}</span>
          {ticket.firstRespondedAt ? <span>首次响应：{formatDateTime(ticket.firstRespondedAt)}</span> : null}
        </div>

        {ticket.resourceSlug || ticket.orderNo ? (
          <div className="ticket-detail__links">
            {ticket.resourceSlug ? (
              <SupportEntityLink
                kind="resource"
                to={`/resources/${encodeURIComponent(ticket.resourceSlug)}`}
                label="关联资源"
                value={ticket.resourceTitle || '查看资源'}
              />
            ) : null}
            {ticket.orderNo ? (
              <SupportEntityLink
                kind="order"
                to={`/orders/${encodeURIComponent(ticket.orderNo)}`}
                label="关联订单"
                value={ticket.orderNo}
              />
            ) : null}
          </div>
        ) : null}

        <section className="ticket-detail__section" aria-labelledby="ticket-detail-description">
          <div className="ticket-detail__section-head">
            <h2 id="ticket-detail-description">问题描述</h2>
            {detail.canEdit && !editing ? <Button type="button" variant="secondary" onClick={() => setEditing(true)}>编辑问题</Button> : null}
          </div>
          {editing ? (
            <form className="ticket-detail__edit-form" onSubmit={handleSaveEdit}>
              <label htmlFor="ticket-edit-subject">工单主题</label>
              <input id="ticket-edit-subject" value={editSubject} onChange={(event) => setEditSubject(event.target.value)} />
              <label htmlFor="ticket-edit-content">问题描述</label>
              <textarea id="ticket-edit-content" rows={6} maxLength={5000} value={editContent} onChange={(event) => setEditContent(event.target.value)} />
              {editError ? <p className="ticket-detail__error" role="alert">{editError}</p> : null}
              <div className="ticket-detail__actions">
                <Button type="button" variant="secondary" disabled={editSaving} onClick={() => { setEditing(false); setEditError(''); setEditSubject(ticket.subject); setEditContent(ticket.content ?? ''); }}>取消</Button>
                <Button type="submit" disabled={editSaving}>{editSaving ? '保存中...' : '保存修改'}</Button>
              </div>
            </form>
          ) : (
            <>
              <p className="ticket-detail__content">{ticket.content || '暂无问题描述'}</p>
              {!detail.canEdit ? <p className="ticket-detail__hint">客服已回复或处理过工单，主题和问题描述不可修改；如需补充，请在下方回复。</p> : null}
            </>
          )}
        </section>

        <section className="ticket-detail__section" aria-labelledby="ticket-detail-thread">
          <h2 id="ticket-detail-thread">沟通记录</h2>
          {messages.length === 0 ? <p className="ticket-detail__hint">暂无回复记录。</p> : (
            <ol className="ticket-detail__thread" aria-label="工单沟通记录">
              {messages.map((message) => (
                <li key={message.id} className={`ticket-detail__message ticket-detail__message--${message.senderRole.toLowerCase()}`}>
                  <div className="ticket-detail__message-meta">
                    <strong>{senderLabel(message)}</strong>
                    <time dateTime={message.createdAt}>{formatDateTime(message.createdAt)}</time>
                  </div>
                  <p>{message.content}</p>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="ticket-detail__section" aria-labelledby="ticket-detail-history">
          <h2 id="ticket-detail-history">状态记录</h2>
          {histories.length === 0 ? <p className="ticket-detail__hint">暂无状态变更记录。</p> : (
            <ol className="ticket-detail__history" aria-label="工单状态变更记录">
              {histories.map((history) => (
                <li key={history.id}>
                  <span className="ticket-detail__history-time">{formatDateTime(history.createdAt)}</span>
                  <span>{historyActor(history)} 将状态从「{ticketStatusLabel(history.fromStatus)}」变更为「{ticketStatusLabel(history.toStatus)}」</span>
                  {history.note ? <small>{history.note}</small> : null}
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="ticket-detail__section" aria-labelledby="ticket-detail-reply">
          <h2 id="ticket-detail-reply">继续回复</h2>
          <form className="ticket-detail__reply-form" onSubmit={handleReply}>
            <textarea
              aria-label="回复内容"
              rows={4}
              maxLength={2000}
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              placeholder="补充问题细节、提供截图说明，或回复客服的处理结果"
            />
            {replyError ? <p className="ticket-detail__error" role="alert">{replyError}</p> : null}
            <div className="ticket-detail__actions">
              <span className="ticket-detail__hint">{ticket.status === 'Closed' ? '发送后会重新打开工单，客服可继续处理。' : '发送后客服会在后台看到你的补充说明。'}</span>
              <Button type="submit" disabled={replySending}>{replySending ? '发送中...' : '发送回复'}</Button>
            </div>
          </form>
        </section>
      </section>
    </div>
  );
}
