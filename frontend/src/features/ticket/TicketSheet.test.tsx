import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeTicket, createTicket, fetchTicketDetail, fetchTickets, replyTicket, updateTicket } from '../../entities/support/api';
import type { UserOrder } from '../../entities/order/types';
import { TicketSheet } from './TicketSheet';

vi.mock('../../entities/support/api', () => ({
  createTicket: vi.fn(),
  closeTicket: vi.fn(),
  fetchTickets: vi.fn(),
  fetchTicketDetail: vi.fn(),
  replyTicket: vi.fn(),
  updateTicket: vi.fn(),
  ticketStatusLabel: (status: string) => status,
  ticketPriorityLabel: (priority?: string) => priority ?? '',
}));

function mockOrders(): UserOrder[] {
  return [
    { orderNo: 'ORD-001', title: '已购资源 A', status: 'Paid', resourceSlug: 'res-a' },
    { orderNo: 'ORD-002', title: '已购资源 B', status: 'Paid', resourceSlug: 'res-b' },
    { orderNo: 'ORD-003', title: '待支付订单', status: 'PendingPayment' },
  ];
}

async function openTicketForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '提工单' }));
  return screen.findByRole('dialog', { name: '提交工单' });
}

describe('TicketSheet', () => {
  beforeEach(() => {
    vi.mocked(fetchTickets).mockResolvedValue([
      {
        id: 1,
        ticketNo: 'TK-001',
        subject: '交付链接打不开',
        category: 'AfterSales',
        priority: 'High',
        orderNo: 'ORD-001',
        resourceSlug: 'res-a',
        resourceTitle: '已购资源 A',
        status: 'Processing',
        currentStage: '客服处理中',
        nextStep: '等待处理结果',
      },
    ]);
    vi.mocked(createTicket).mockResolvedValue({ id: 2, subject: '新工单', status: 'Submitted', currentStage: '已提交', nextStep: '等待客服受理' });
    vi.mocked(closeTicket).mockResolvedValue({
      id: 1,
      ticketNo: 'TK-001',
      subject: '交付链接打不开',
      status: 'Closed',
      currentStage: '已关闭',
      nextStep: '如仍有问题可再次提交工单',
    });
    vi.mocked(fetchTicketDetail).mockResolvedValue({
      ticket: {
        id: 1,
        ticketNo: 'TK-001',
        subject: '交付链接打不开',
        content: '点击网盘链接后提示不存在。',
        status: 'Processing',
        category: 'AfterSales',
        priority: 'High',
        canEdit: false,
        createdAt: '2026-11-03T10:00:00Z',
        updatedAt: '2026-11-03T10:05:00Z',
      },
      canEdit: false,
      messages: [
        { id: 1, ticketId: 1, senderRole: 'Admin', senderName: '客服小李', content: '已收到，正在核查。', createdAt: '2026-11-03T10:05:00Z' },
      ],
      statusHistory: [
        { id: 1, ticketId: 1, fromStatus: 'Open', toStatus: 'Processing', changedByRole: 'Admin', changedByName: '客服小李', note: '工单状态变更为 处理中', createdAt: '2026-11-03T10:05:00Z' },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    vi.mocked(fetchTickets).mockReset();
    vi.mocked(createTicket).mockReset();
    vi.mocked(closeTicket).mockReset();
    vi.mocked(fetchTicketDetail).mockReset();
    vi.mocked(replyTicket).mockReset();
    vi.mocked(updateTicket).mockReset();
  });

  it('shows the ticket list by default and opens the create form from the button', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);

    expect(await screen.findByRole('list', { name: '工单列表' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: '提交工单' })).not.toBeInTheDocument();

    await openTicketForm(user);
    expect(screen.getByLabelText('工单主题')).toBeInTheDocument();
    expect(screen.getByLabelText('问题描述')).toBeInTheDocument();
  });

  it('renders tickets as a semantic list and shows current stage plus next step for each status', async () => {
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);

    expect(await screen.findByRole('list', { name: '工单列表' })).toBeInTheDocument();
    const item = screen.getByRole('listitem', { name: /交付链接打不开/ });
    expect(item.classList.contains('dashboard-page__item--clickable')).toBe(true);
    expect(item).toHaveTextContent('当前阶段：客服处理中');
    expect(item).toHaveTextContent('下一步：等待处理结果');
  });

  it('clicks the whole ticket card to open the detail dialog with visible affordance', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);

    const item = await screen.findByRole('listitem', { name: /交付链接打不开/ });
    expect(within(item).getByText('查看详情')).toBeInTheDocument();
    expect(within(item).getByRole('button', { name: '交付链接打不开' })).toBeInTheDocument();

    await user.click(item);

    const dialog = await screen.findByRole('dialog', { name: '工单详情' });
    expect(await within(dialog).findByText('点击网盘链接后提示不存在。')).toBeInTheDocument();
    expect(within(dialog).getByRole('list', { name: '工单沟通记录' })).toHaveTextContent('已收到，正在核查。');
  });

  it('关联资源和订单在工单列表中可点击进入', async () => {
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);

    const item = await screen.findByRole('listitem', { name: /交付链接打不开/ });
    expect(item.querySelector('a[href="/resources/res-a"]')).toHaveTextContent(/关联资源.*已购资源 A/);
    expect(item.querySelector('a[href="/orders/ORD-001"]')).toHaveTextContent(/关联订单.*ORD-001/);
  });

  it('关联资源选择器支持搜索并按订单选择', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);
    await openTicketForm(user);

    await user.click(screen.getByRole('button', { name: /关联资源\/订单/ }));
    expect(screen.getByLabelText('搜索资源或订单号')).toBeInTheDocument();
    await user.type(screen.getByLabelText('搜索资源或订单号'), '已购资源 B');
    await user.click(screen.getByRole('option', { name: /已购资源 B/ }));
    expect(screen.getByRole('button', { name: /关联资源\/订单/ })).toHaveTextContent('已购资源 B');
  });

  // RED: TicketSheet allows submitting without selecting an order (optional)
  it('工单可以不关联订单直接提交', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);
    await openTicketForm(user);

    await user.type(screen.getByLabelText('工单主题'), '测试主题');
    await user.type(screen.getByLabelText('问题描述'), '测试描述');
    await user.click(screen.getByRole('button', { name: '提交工单' }));

    await waitFor(() => expect(createTicket).toHaveBeenCalled());
    expect(createTicket).toHaveBeenCalledWith(
      expect.objectContaining({ orderNo: '' })
    );
  });

  it('关联资源选择器只展示已支付订单', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);
    await openTicketForm(user);

    await user.click(screen.getByRole('button', { name: /关联资源\/订单/ }));
    const options = within(screen.getByRole('listbox', { name: '已购资源' })).getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent('已购资源 A');
    expect(options[1]).toHaveTextContent('已购资源 B');
    expect(screen.queryByText('待支付订单')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '不关联订单' }));
  });

  it('guards blank content and does not call the create api', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);
    await openTicketForm(user);

    await user.type(screen.getByLabelText('工单主题'), '   ');
    await user.click(screen.getByRole('button', { name: '提交工单' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('请输入工单主题和问题描述');
    expect(createTicket).not.toHaveBeenCalled();
  });

  it('submits a ticket once, refreshes the list, and clears the form', async () => {
    const user = userEvent.setup();
    let resolveSubmit: (value: unknown) => void = () => undefined;
    vi.mocked(createTicket).mockReturnValueOnce(new Promise((resolve) => { resolveSubmit = resolve; }));
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);
    await openTicketForm(user);

    await user.type(screen.getByLabelText('工单主题'), '下载失败');
    await user.selectOptions(screen.getByLabelText('问题分类'), 'AfterSales');
    await user.selectOptions(screen.getByLabelText('优先级'), 'High');
    await user.click(screen.getByRole('button', { name: /关联资源\/订单/ }));
    await user.click(screen.getByRole('option', { name: /已购资源 B/ }));
    await user.type(screen.getByLabelText('问题描述'), '点击下载提示失败');
    const button = screen.getByRole('button', { name: '提交工单' });
    await user.click(button);
    await user.click(button);
    resolveSubmit({ id: 2, subject: '下载失败', status: 'Submitted', currentStage: '已提交', nextStep: '等待客服受理' });

    await waitFor(() => expect(createTicket).toHaveBeenCalledTimes(1));
    expect(createTicket).toHaveBeenCalledWith({ subject: '下载失败', category: 'AfterSales', priority: 'High', orderNo: 'ORD-002', content: '点击下载提示失败' });
    await waitFor(() => expect(fetchTickets).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog', { name: '提交工单' })).not.toBeInTheDocument();
    await openTicketForm(user);
    expect(screen.getByLabelText('问题描述')).toHaveValue('');
  });

  it('renders refreshed tickets after submit when initial tickets were provided by dashboard', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchTickets).mockResolvedValueOnce([
      { id: 3, ticketNo: 'TK-NEW', subject: '刷新后的工单', status: 'Submitted', currentStage: '已提交', nextStep: '等待客服受理' },
    ]);
    render(<MemoryRouter><TicketSheet orders={mockOrders()} initialTickets={[
      { id: 1, ticketNo: 'TK-OLD', subject: '旧工单', status: 'Processing', currentStage: '客服处理中', nextStep: '等待处理结果' },
    ]} /></MemoryRouter>);
    await openTicketForm(user);

    await user.type(screen.getByLabelText('工单主题'), '刷新列表');
    await user.type(screen.getByLabelText('问题描述'), '提交后应展示刷新结果');
    await user.click(screen.getByRole('button', { name: '提交工单' }));

    await waitFor(() => expect(fetchTickets).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('刷新后的工单')).toBeInTheDocument();
    expect(screen.queryByText('旧工单')).not.toBeInTheDocument();
  });

  it('keeps created ticket visible and shows refresh warning when post-submit refresh fails', async () => {
    const user = userEvent.setup();
    vi.mocked(createTicket).mockResolvedValueOnce({ id: 4, ticketNo: 'TK-CREATED', subject: '已创建工单', status: 'Submitted', currentStage: '已提交', nextStep: '等待客服受理' });
    vi.mocked(fetchTickets).mockRejectedValueOnce(new Error('refresh failed'));
    render(<MemoryRouter><TicketSheet orders={mockOrders()} initialTickets={[]} /></MemoryRouter>);
    await openTicketForm(user);

    await user.type(screen.getByLabelText('工单主题'), '已创建工单');
    await user.type(screen.getByLabelText('问题描述'), '创建成功但刷新失败');
    await user.click(screen.getByRole('button', { name: '提交工单' }));

    expect(await screen.findByText('已创建工单')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('工单已提交，列表刷新失败，请稍后手动刷新');
    expect(screen.queryByText('工单提交失败，请稍后重试')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: '提交工单' })).not.toBeInTheDocument();
    await openTicketForm(user);
    expect(screen.getByLabelText('问题描述')).toHaveValue('');
  });

  it('allows the user to close their own open ticket', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);

    const item = await screen.findByRole('listitem', { name: /交付链接打不开/ });
    await user.click(within(item).getByRole('button', { name: '关闭工单' }));

    expect(screen.getByRole('dialog', { name: '关闭工单' })).toHaveTextContent('确认关闭工单「交付链接打不开」？');
    await user.click(screen.getByRole('button', { name: '确认关闭' }));

    await waitFor(() => expect(closeTicket).toHaveBeenCalledWith(1));
    expect(item).toHaveTextContent('Closed');
    expect(within(item).queryByRole('button', { name: '关闭工单' })).not.toBeInTheDocument();
  });

  it('shows only the three newest tickets and searches the full list in an overlay', async () => {
    const user = userEvent.setup();
    const manyTickets = Array.from({ length: 5 }, (_, index) => ({
      id: index + 1,
      ticketNo: `TK-OLD-${index}`,
      subject: `历史工单 ${index}`,
      status: 'Processing',
      currentStage: '客服处理中',
      nextStep: '等待处理结果',
      createdAt: `2026-05-2${index}T10:00:00Z`,
    }));

    render(
      <MemoryRouter>
        <TicketSheet orders={mockOrders()} initialTickets={manyTickets} />
      </MemoryRouter>,
    );

    const previewItems = screen.getByRole('list', { name: '工单列表' }).querySelectorAll('[role="listitem"]');
    expect(previewItems).toHaveLength(3);
    expect(previewItems[0]).toHaveTextContent('历史工单 4');

    await user.click(screen.getByRole('button', { name: '查看更多' }));
    const dialog = await screen.findByRole('dialog', { name: '全部工单' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(5);

    await user.type(within(dialog).getByLabelText('搜索工单'), '历史工单 0');
    expect(within(dialog).getByText('历史工单 0')).toBeInTheDocument();
    expect(within(dialog).queryByText('历史工单 4')).not.toBeInTheDocument();
    expect(within(dialog).getByText(/共 1 条工单/)).toBeInTheDocument();
  });

  it('shows a visible error and keeps form data when submission fails', async () => {
    const user = userEvent.setup();
    vi.mocked(createTicket).mockRejectedValueOnce(new Error('network'));
    render(<MemoryRouter><TicketSheet orders={mockOrders()} /></MemoryRouter>);
    await openTicketForm(user);

    await user.type(screen.getByLabelText('工单主题'), '下载失败');
    await user.type(screen.getByLabelText('问题描述'), '请协助处理');
    await user.click(screen.getByRole('button', { name: '提交工单' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('工单提交失败，请稍后重试');
    expect(screen.getByLabelText('工单主题')).toHaveValue('下载失败');
    expect(screen.getByLabelText('问题描述')).toHaveValue('请协助处理');
  });
});
