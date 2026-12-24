import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchTicketDetail, replyTicket, updateTicket, type TicketDetail } from '../../entities/support/api';
import { TicketDetailPanel } from './TicketDetailPanel';

vi.mock('../../entities/support/api', () => ({
  fetchTicketDetail: vi.fn(),
  updateTicket: vi.fn(),
  replyTicket: vi.fn(),
  ticketStatusLabel: (status: string) => ({ Open: '待处理', Processing: '处理中', Resolved: '已解决', Closed: '已关闭' } as Record<string, string>)[status] ?? status,
  ticketPriorityLabel: (priority?: string) => priority ?? '',
}));

const mockedFetchTicketDetail = vi.mocked(fetchTicketDetail);
const mockedUpdateTicket = vi.mocked(updateTicket);
const mockedReplyTicket = vi.mocked(replyTicket);

function detail(overrides: Partial<TicketDetail> = {}): TicketDetail {
  return {
    ticket: {
      id: 1,
      ticketNo: 'TK-001',
      subject: '交付链接打不开',
      content: '点击网盘链接后提示不存在。',
      status: 'Open',
      category: 'Delivery',
      priority: 'High',
      canEdit: true,
      canClose: true,
      createdAt: '2026-11-03T10:00:00Z',
      updatedAt: '2026-11-03T10:00:00Z',
    },
    canEdit: true,
    messages: [
      { id: 1, ticketId: 1, senderRole: 'User', senderName: '张三', content: '补充：换浏览器也一样。', createdAt: '2026-11-03T10:05:00Z' },
      { id: 2, ticketId: 1, senderRole: 'Admin', senderName: '客服小李', content: '已收到，正在核查。', createdAt: '2026-11-03T10:10:00Z' },
    ],
    statusHistory: [
      { id: 1, ticketId: 1, fromStatus: 'Open', toStatus: 'Processing', changedByRole: 'Admin', changedByName: '客服小李', note: '开始处理', createdAt: '2026-11-03T10:10:00Z' },
    ],
    ...overrides,
  };
}

function renderPanel() {
  return render(
    <MemoryRouter>
      <TicketDetailPanel ticketId={1} />
    </MemoryRouter>,
  );
}

describe('TicketDetailPanel', () => {
  beforeEach(() => {
    mockedFetchTicketDetail.mockReset();
    mockedUpdateTicket.mockReset();
    mockedReplyTicket.mockReset();
    mockedFetchTicketDetail.mockResolvedValue(detail());
  });

  afterEach(() => {
    cleanup();
  });

  it('renders description, conversation and status history with timestamps', async () => {
    renderPanel();

    expect(await screen.findByRole('heading', { name: '交付链接打不开' })).toBeInTheDocument();
    expect(screen.getByText('点击网盘链接后提示不存在。')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: '工单沟通记录' })).toHaveTextContent('补充：换浏览器也一样。');
    expect(screen.getByRole('list', { name: '工单状态变更记录' })).toHaveTextContent('从「待处理」变更为「处理中」');
  });

  it('lets the user edit the issue before the ticket is handled', async () => {
    const user = userEvent.setup();
    mockedUpdateTicket.mockResolvedValueOnce(detail({ ticket: { ...detail().ticket, subject: '新的主题', content: '新的描述' }, canEdit: true }));
    renderPanel();

    await user.click(await screen.findByRole('button', { name: '编辑问题' }));
    await user.clear(screen.getByRole('textbox', { name: '工单主题' }));
    await user.type(screen.getByRole('textbox', { name: '工单主题' }), '新的主题');
    await user.clear(screen.getByRole('textbox', { name: '问题描述' }));
    await user.type(screen.getByRole('textbox', { name: '问题描述' }), '新的描述');
    await user.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(mockedUpdateTicket).toHaveBeenCalledWith(1, { subject: '新的主题', content: '新的描述' }));
    expect(await screen.findByRole('heading', { name: '新的主题' })).toBeInTheDocument();
  });

  it('lets the user append replies after the ticket is handled', async () => {
    const user = userEvent.setup();
    const handled = detail({
      canEdit: false,
      ticket: { ...detail().ticket, status: 'Processing', canEdit: false },
      messages: detail().messages,
    });
    mockedFetchTicketDetail.mockResolvedValueOnce(handled);
    mockedReplyTicket.mockResolvedValueOnce(detail({
      canEdit: false,
      ticket: { ...handled.ticket, status: 'Processing' },
      messages: [...handled.messages, { id: 3, ticketId: 1, senderRole: 'User', senderName: '张三', content: '我补充一张截图。', createdAt: '2026-11-03T10:20:00Z' }],
      statusHistory: handled.statusHistory,
    }));
    renderPanel();

    expect(await screen.findByText(/客服已回复或处理过工单/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '编辑问题' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('回复内容'), '我补充一张截图。');
    await user.click(screen.getByRole('button', { name: '发送回复' }));

    await waitFor(() => expect(mockedReplyTicket).toHaveBeenCalledWith(1, '我补充一张截图。'));
    expect(await screen.findByText('我补充一张截图。')).toBeInTheDocument();
  });

  it('tells the user that replying to a closed ticket reopens it', async () => {
    mockedFetchTicketDetail.mockResolvedValueOnce(detail({
      canEdit: false,
      ticket: { ...detail().ticket, status: 'Closed', canEdit: false, canClose: false },
    }));
    renderPanel();

    expect(await screen.findByText('发送后会重新打开工单，客服可继续处理。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '编辑问题' })).not.toBeInTheDocument();
  });
});
