import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { closeTicket, createTicket, fetchTickets, ticketPriorityLabel, ticketStatusLabel, type Ticket } from '../../entities/support/api';
import type { UserOrder } from '../../entities/order/types';
import { Button } from '../../shared/ui/Button';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { Icon } from '../../shared/ui/Icon';
import { createApiError } from '../../shared/api/http';
import { formatDateTime } from '../../shared/format/date';
import { ResourceOrderPicker } from '../support/ResourceOrderPicker';
import '../support/support-sheet.css';
import { SupportEntityLink } from '../support/SupportLink';
import { TicketDetailPanel } from './TicketDetailPanel';

type TicketSheetProps = {
  initialTickets?: Ticket[];
  orders?: UserOrder[];
};

const PREVIEW_LIMIT = 3;

function filterPaidOrders(orders: UserOrder[]) {
  return orders.filter((o) => o.status === 'Paid');
}

function ticketTime(value?: string) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function sortTicketsByRecent(tickets: Ticket[]) {
  return tickets
    .map((ticket, index) => ({ ticket, index }))
    .sort((left, right) => {
      const timeDiff = ticketTime(right.ticket.createdAt) - ticketTime(left.ticket.createdAt);
      return timeDiff || right.ticket.id - left.ticket.id || left.index - right.index;
    })
    .map((item) => item.ticket);
}

function ticketSearchText(ticket: Ticket) {
  return [
    ticket.subject,
    ticket.ticketNo,
    ticket.orderNo,
    ticket.resourceTitle,
    ticket.resourceSlug,
    ticket.status,
    ticketStatusLabel(ticket.status),
    ticket.currentStage,
    ticket.nextStep,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export function TicketSheet({ initialTickets, orders = [] }: TicketSheetProps) {
  const [tickets, setTickets] = useState<Ticket[]>(initialTickets ?? []);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('AfterSales');
  const [priority, setPriority] = useState('Medium');
  const [orderNo, setOrderNo] = useState('');
  const [content, setContent] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [listError, setListError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketToClose, setTicketToClose] = useState<Ticket | null>(null);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [closeError, setCloseError] = useState('');
  const [detailTicketId, setDetailTicketId] = useState<number | null>(null);
  const [listExpanded, setListExpanded] = useState(false);
  const [ticketKeyword, setTicketKeyword] = useState('');
  const submittingRef = useRef(false);
  const sortedTickets = useMemo(() => sortTicketsByRecent(tickets), [tickets]);
  const visibleTickets = useMemo(() => sortedTickets.slice(0, PREVIEW_LIMIT), [sortedTickets]);
  const filteredTickets = useMemo(() => {
    const query = ticketKeyword.trim().toLowerCase();
    return query ? sortedTickets.filter((ticket) => ticketSearchText(ticket).includes(query)) : sortedTickets;
  }, [sortedTickets, ticketKeyword]);
  const paidOrders = filterPaidOrders(orders);

  async function loadTickets() {
    const data = await fetchTickets();
    setTickets(data);
  }

  useEffect(() => {
    let active = true;
    if (initialTickets) {
      return () => {
        active = false;
      };
    }

    fetchTickets()
      .then((data) => {
        if (active) {
          setTickets(data);
        }
      })
      .catch(() => {
        if (active) {
          setListError('工单列表加载失败，请稍后重试');
        }
      });

    return () => {
      active = false;
    };
  }, [initialTickets]);

  function closeListOverlay() {
    setListExpanded(false);
    setTicketKeyword('');
  }

  function openTicketDetail(ticketId: number) {
    closeListOverlay();
    setDetailTicketId(ticketId);
  }

  function openCloseConfirm(ticket: Ticket) {
    closeListOverlay();
    setCloseError('');
    setTicketToClose(ticket);
  }

  function handleTicketChange(updated: Ticket) {
    setTickets((current) => current.map((ticket) => ticket.id === updated.id ? { ...ticket, ...updated } : ticket));
  }

  async function handleCloseTicket() {
    if (!ticketToClose || closingId !== null) return;
    const target = ticketToClose;
    setClosingId(target.id);
    setCloseError('');
    try {
      const updated = await closeTicket(target.id);
      setTickets((current) => current.map((ticket) => ticket.id === target.id ? updated : ticket));
      setTicketToClose(null);
    } catch (reason: unknown) {
      setCloseError(createApiError(reason).message || '关闭工单失败，请稍后重试');
    } finally {
      setClosingId(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }

    const payload = {
      subject: subject.trim(),
      category,
      priority,
      orderNo: orderNo.trim(),
      content: content.trim(),
    };

    if (!payload.subject || !payload.content) {
      setFormError('请输入工单主题和问题描述');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setFormError('');
    setListError('');

    try {
      const createdTicket = await createTicket(payload);
      setSubject('');
      setCategory('AfterSales');
      setPriority('Medium');
      setOrderNo('');
      setContent('');
      setTickets((current) => [createdTicket, ...current.filter((ticket) => ticket.id !== createdTicket.id)]);
      setFormOpen(false);
      try {
        await loadTickets();
      } catch {
        setListError('工单已提交，列表刷新失败，请稍后手动刷新');
      }
    } catch {
      setFormError('工单提交失败，请稍后重试');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  function renderTicketCard(ticket: Ticket) {
    return (
      <article
        className="dashboard-page__item dashboard-page__item--clickable ticket-list-item"
        key={ticket.id}
        role="listitem"
        aria-label={`${ticket.subject} ${ticket.ticketNo ?? ''}`.trim()}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a, button')) return;
          openTicketDetail(ticket.id);
        }}
      >
        <div className="dashboard-page__item-main">
          <h3>
            <button type="button" className="ticket-title-button" onClick={() => openTicketDetail(ticket.id)}>
              {ticket.subject}
            </button>
          </h3>
          {ticket.ticketNo ? <p>{ticket.ticketNo}</p> : null}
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
          <p>当前阶段：{ticket.currentStage}</p>
          <p>下一步：{ticket.nextStep}</p>
          {ticket.firstRespondedAt ? (
            <p>首次响应：{formatDateTime(ticket.firstRespondedAt)}</p>
          ) : ticket.slaDueAt && ticket.status !== 'Closed' && ticket.status !== 'Resolved' ? (
            <p>{ticket.slaBreached ? '已超过首次响应时限，客服会尽快处理' : `预计 ${formatDateTime(ticket.slaDueAt)} 前首次回复`}</p>
          ) : null}
          {ticket.createdAt ? <small>{formatDateTime(ticket.createdAt)}</small> : null}
          <span className="ticket-list-item__view" aria-hidden="true">
            查看详情
            <Icon name="chevron-right" size={14} />
          </span>
        </div>
        <div className="dashboard-page__item-action">
          <span className="dashboard-page__badge">{ticketStatusLabel(ticket.status)}</span>
          {ticket.priority ? <strong>{ticketPriorityLabel(ticket.priority)}</strong> : null}
          {ticket.status !== 'Closed' ? (
            <Button
              type="button"
              variant="secondary"
              disabled={closingId === ticket.id}
              onClick={(event) => {
                event.stopPropagation();
                openCloseConfirm(ticket);
              }}
            >
              {closingId === ticket.id ? '关闭中...' : '关闭工单'}
            </Button>
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <section className="support-sheet" aria-label="工单服务">
      <div className="ticket-list-head">
        <div>
          <p className="page-eyebrow">售后支持</p>
          <h2>我的工单</h2>
        </div>
        <div className="ticket-list-head__actions">
          {sortedTickets.length > PREVIEW_LIMIT ? (
            <Button type="button" variant="secondary" onClick={() => setListExpanded(true)}>
              查看更多
            </Button>
          ) : null}
          <Button
            type="button"
            onClick={() => {
              setFormError('');
              setFormOpen(true);
            }}
          >
            提工单
          </Button>
        </div>
      </div>

      {listError ? <p className="support-sheet__error" role="alert">{listError}</p> : null}

      <BottomSheet
        open={formOpen}
        onClose={() => { if (!submitting) setFormOpen(false); }}
        title="提交工单"
        showClose
        footer={(
          <Button type="submit" form="ticket-form" disabled={submitting}>
            {submitting ? '提交中...' : '提交工单'}
          </Button>
        )}
      >
        <div className="support-sheet__card">
          <form id="ticket-form" onSubmit={handleSubmit} noValidate>
            <div className="support-form-group">
              <label htmlFor="ticket-subject">工单主题</label>
              <input id="ticket-subject" value={subject} onChange={(event) => setSubject(event.target.value)} />
            </div>

            <div className="support-form-group">
              <label htmlFor="ticket-category">问题分类</label>
              <select id="ticket-category" value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="AfterSales">售后问题</option>
                <option value="Delivery">交付问题</option>
                <option value="License">授权咨询</option>
                <option value="Refund">退款相关</option>
                <option value="General">其他问题</option>
              </select>
            </div>

            <div className="support-form-group">
              <label htmlFor="ticket-priority">优先级</label>
              <select id="ticket-priority" value={priority} onChange={(event) => setPriority(event.target.value)}>
                <option value="Medium">普通</option>
                <option value="High">高</option>
                <option value="Low">低</option>
              </select>
            </div>

            <ResourceOrderPicker
              id="ticket-order-no"
              label="关联资源/订单（可选）"
              orders={paidOrders}
              value={orderNo}
              onChange={setOrderNo}
              allowClear
              placeholder="选择要关联的已购资源"
            />

            <div className="support-form-group">
              <label htmlFor="ticket-content">问题描述</label>
              <textarea id="ticket-content" rows={4} maxLength={5000} value={content} onChange={(event) => setContent(event.target.value)} />
            </div>

            {formError ? <p className="support-sheet__error" role="alert">{formError}</p> : null}
          </form>
        </div>
      </BottomSheet>

      {visibleTickets.length === 0 ? <p className="dashboard-page__empty">暂无工单</p> : null}
      {visibleTickets.length > 0 ? (
        <div className="dashboard-page__list" role="list" aria-label="工单列表">
          {visibleTickets.map((ticket) => renderTicketCard(ticket))}
        </div>
      ) : null}

      <BottomSheet open={listExpanded} onClose={closeListOverlay} title="全部工单" full>
        <div className="dashboard-page__overlay-search">
          <Icon name="search" size={16} />
          <input
            aria-label="搜索工单"
            placeholder="搜索工单主题、编号、资源或订单号"
            value={ticketKeyword}
            onChange={(event) => setTicketKeyword(event.target.value)}
          />
        </div>
        <p className="dashboard-page__overlay-count">
          共 {filteredTickets.length} 条工单{ticketKeyword.trim() ? '（已筛选）' : ''}
        </p>
        <div className="dashboard-page__list" role="list" aria-label="全部工单列表">
          {filteredTickets.map((ticket) => renderTicketCard(ticket))}
        </div>
        {filteredTickets.length === 0 ? <p className="dashboard-page__empty">没有匹配的工单</p> : null}
      </BottomSheet>

      <BottomSheet
        open={Boolean(ticketToClose)}
        onClose={() => { if (closingId === null) setTicketToClose(null); }}
        title="关闭工单"
      >
        <div className="ticket-close-sheet">
          <p>
            确认关闭工单「{ticketToClose?.subject}」？关闭后工单仍会保留在列表中，但客服将不再继续处理。
          </p>
          {closeError ? <p className="support-sheet__error" role="alert">{closeError}</p> : null}
          <div className="ticket-close-sheet__actions">
            <Button type="button" variant="secondary" disabled={closingId !== null} onClick={() => setTicketToClose(null)}>取消</Button>
            <Button type="button" disabled={closingId !== null} onClick={() => void handleCloseTicket()}>
              {closingId !== null ? '关闭中...' : '确认关闭'}
            </Button>
          </div>
        </div>
      </BottomSheet>

      <BottomSheet
        open={detailTicketId !== null}
        onClose={() => setDetailTicketId(null)}
        title="工单详情"
        full
      >
        {detailTicketId !== null ? (
          <TicketDetailPanel
            key={detailTicketId}
            ticketId={detailTicketId}
            onTicketChange={handleTicketChange}
          />
        ) : null}
      </BottomSheet>
    </section>
  );
}
