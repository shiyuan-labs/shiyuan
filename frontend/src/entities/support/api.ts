import { http } from '../../shared/api/http';
import { NOTICE_REFRESH_EVENT } from '../../features/auth/authStore';

export type SupportStatus = 'Open' | 'Processing' | 'Resolved' | 'Closed' | 'Pending' | 'Approved' | 'Rejected' | 'Refunding' | 'Refunded' | string;

export type Ticket = {
  id: number;
  ticketNo?: string;
  subject: string;
  category?: string;
  priority?: string;
  orderNo?: string;
  resourceSlug?: string | null;
  resourceTitle?: string | null;
  content?: string;
  adminReply?: string;
  status: SupportStatus;
  currentStage: string;
  nextStep: string;
  firstRespondedAt?: string | null;
  handledAt?: string | null;
  canEdit?: boolean;
  canClose?: boolean;
  slaDueAt?: string | null;
  slaBreached?: boolean;
  slaHours?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type TicketMessage = {
  id: number;
  ticketId: number;
  senderRole: 'User' | 'Admin' | 'System' | string;
  senderName: string;
  content: string;
  createdAt: string;
};

export type TicketStatusHistory = {
  id: number;
  ticketId: number;
  fromStatus: string;
  toStatus: string;
  changedByRole: 'User' | 'Admin' | 'System' | string;
  changedByName: string;
  note?: string;
  createdAt: string;
};

export type TicketDetail = {
  ticket: Ticket;
  canEdit: boolean;
  messages: TicketMessage[];
  statusHistory: TicketStatusHistory[];
};

export type Refund = {
  id: number;
  refundNo?: string;
  orderNo: string;
  resourceSlug?: string | null;
  resourceTitle?: string | null;
  reason: string;
  detail?: string;
  status: SupportStatus;
  amount?: number;
  checkInCoinAmount?: number;
  currentStage: string;
  nextStep: string;
  createdAt?: string;
};

export type CreateTicketInput = {
  subject: string;
  category: string;
  priority: string;
  orderNo: string;
  content: string;
};

export type CreateRefundInput = {
  orderNo: string;
  reason: string;
  detail: string;
};

type TicketResponse = Omit<Ticket, 'currentStage' | 'nextStep'> & {
  currentStage?: string;
  nextStep?: string;
};

type RefundResponse = Omit<Refund, 'currentStage' | 'nextStep'> & {
  currentStage?: string;
  nextStep?: string;
};

const ticketStageMap: Record<string, { currentStage: string; nextStep: string }> = {
  Open: { currentStage: '已提交', nextStep: '等待客服受理' },
  Submitted: { currentStage: '已提交', nextStep: '等待客服受理' },
  Processing: { currentStage: '客服处理中', nextStep: '等待处理结果' },
  Reviewing: { currentStage: '客服处理中', nextStep: '等待处理结果' },
  Resolved: { currentStage: '已解决', nextStep: '如仍有问题可再次提交工单' },
  Closed: { currentStage: '已关闭', nextStep: '如仍有问题可再次提交工单' },
  Rejected: { currentStage: '无法受理', nextStep: '补充材料后重新提交' },
};

const refundStageMap: Record<string, { currentStage: string; nextStep: string }> = {
  Pending: { currentStage: '待审核', nextStep: '等待平台审核' },
  Submitted: { currentStage: '已提交', nextStep: '等待平台审核' },
  Reviewing: { currentStage: '平台审核中', nextStep: '审核通过后进入退款' },
  Approved: { currentStage: '已通过', nextStep: '退款金额将原路返回' },
  Refunding: { currentStage: '退款处理中', nextStep: '等待支付渠道回传结果' },
  AwaitingExternalRefund: { currentStage: '待外部退款', nextStep: '支付渠道处理中，到账时间以渠道为准' },
  ExternalRefunded: { currentStage: '已退款', nextStep: '原支付渠道退款已完成' },
  ExternalRefundFailed: { currentStage: '退款未完成', nextStep: '平台正在重新处理，可联系客服' },
  Refunded: { currentStage: '已退款', nextStep: '查看原支付渠道到账情况' },
  Rejected: { currentStage: '审核未通过', nextStep: '可补充说明后提交工单' },
  Closed: { currentStage: '已关闭', nextStep: '如仍有疑问请提交工单' },
};

const ticketStatusLabels: Record<string, string> = {
  Open: '待处理',
  Processing: '处理中',
  Resolved: '已解决',
  Closed: '已关闭',
  Rejected: '无法受理',
};

const refundStatusLabels: Record<string, string> = {
  Pending: '待审核',
  Approved: '已通过',
  Rejected: '已拒绝',
  AwaitingExternalRefund: '待外部退款',
  ExternalRefunded: '已退款',
  ExternalRefundFailed: '退款未完成',
};

const priorityLabels: Record<string, string> = {
  Low: '低',
  Medium: '普通',
  High: '高',
  Urgent: '紧急',
};

export function ticketStatusLabel(status: string): string {
  return ticketStatusLabels[status] ?? status;
}

export function refundStatusLabel(status: string): string {
  return refundStatusLabels[status] ?? status;
}

export function ticketPriorityLabel(priority?: string): string {
  return priority ? priorityLabels[priority] ?? priority : '';
}

function fallbackStage(status: SupportStatus, map: Record<string, { currentStage: string; nextStep: string }>) {
  return map[String(status)] ?? { currentStage: String(status || '待处理'), nextStep: '等待下一步通知' };
}

export function mapTicket(ticket: TicketResponse): Ticket {
  const fallback = fallbackStage(ticket.status, ticketStageMap);
  return {
    ...ticket,
    currentStage: ticket.currentStage || fallback.currentStage,
    nextStep: ticket.nextStep || fallback.nextStep,
  };
}

export function mapRefund(refund: RefundResponse): Refund {
  const fallback = fallbackStage(refund.status, refundStageMap);
  return {
    ...refund,
    currentStage: refund.currentStage || fallback.currentStage,
    nextStep: refund.nextStep || fallback.nextStep,
  };
}

export async function fetchTickets(): Promise<Ticket[]> {
  const { data } = await http.get<TicketResponse[]>('/account/tickets');
  return data.map(mapTicket);
}

export async function createTicket(input: CreateTicketInput): Promise<Ticket> {
  const { data } = await http.post<TicketResponse>('/account/tickets', input);
  window.dispatchEvent(new Event(NOTICE_REFRESH_EVENT));
  return mapTicket(data);
}

export async function fetchTicketDetail(id: number): Promise<TicketDetail> {
  const { data } = await http.get<{ ticket: TicketResponse; canEdit?: boolean; messages?: TicketMessage[]; statusHistory?: TicketStatusHistory[] }>(`/account/tickets/${id}`);
  return {
    ticket: mapTicket(data.ticket),
    canEdit: Boolean(data.canEdit),
    messages: data.messages ?? [],
    statusHistory: data.statusHistory ?? [],
  };
}

export async function updateTicket(id: number, input: { subject: string; content: string }): Promise<TicketDetail> {
  const { data } = await http.put<{ ticket: TicketResponse; canEdit?: boolean; messages?: TicketMessage[]; statusHistory?: TicketStatusHistory[] }>(`/account/tickets/${id}`, input);
  return {
    ticket: mapTicket(data.ticket),
    canEdit: Boolean(data.canEdit),
    messages: data.messages ?? [],
    statusHistory: data.statusHistory ?? [],
  };
}

export async function replyTicket(id: number, content: string): Promise<TicketDetail> {
  const { data } = await http.post<{ ticket: TicketResponse; canEdit?: boolean; messages?: TicketMessage[]; statusHistory?: TicketStatusHistory[] }>(`/account/tickets/${id}/messages`, { content });
  return {
    ticket: mapTicket(data.ticket),
    canEdit: Boolean(data.canEdit),
    messages: data.messages ?? [],
    statusHistory: data.statusHistory ?? [],
  };
}

export async function closeTicket(id: number): Promise<Ticket> {
  const { data } = await http.post<TicketResponse>(`/account/tickets/${id}/close`);
  return mapTicket(data);
}

export async function fetchRefunds(): Promise<Refund[]> {
  const { data } = await http.get<RefundResponse[]>('/account/refunds');
  return data.map(mapRefund);
}

export async function createRefund(input: CreateRefundInput): Promise<Refund> {
  const { data } = await http.post<RefundResponse>('/account/refunds', input);
  window.dispatchEvent(new Event(NOTICE_REFRESH_EVENT));
  return mapRefund(data);
}
