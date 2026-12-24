import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRefund, fetchRefunds } from '../../entities/support/api';
import type { UserOrder } from '../../entities/order/types';
import { RefundSheet } from './RefundSheet';

vi.mock('../../entities/support/api', () => ({
  createRefund: vi.fn(),
  fetchRefunds: vi.fn(),
  refundStatusLabel: (status: string) => status,
}));

function mockOrders(): UserOrder[] {
  return [
    { orderNo: 'ORD-001', title: '已购资源 A', status: 'Paid', resourceSlug: 'res-a' },
    { orderNo: 'ORD-002', title: '已购资源 B', status: 'Paid', resourceSlug: 'res-b' },
    { orderNo: 'ORD-003', title: '待支付订单', status: 'PendingPayment' },
  ];
}

describe('RefundSheet', () => {
  beforeEach(() => {
    vi.mocked(fetchRefunds).mockResolvedValue([
      {
        id: 1,
        refundNo: 'RF-001',
        orderNo: 'ORD-001',
        resourceSlug: 'res-a',
        resourceTitle: '已购资源 A',
        reason: '资源与预期不符',
        detail: '功能范围不一致',
        status: 'Reviewing',
        currentStage: '平台审核中',
        nextStep: '审核通过后进入退款',
      },
    ]);
    vi.mocked(createRefund).mockResolvedValue({ id: 2, orderNo: 'ORD-002', reason: '重复购买', status: 'Submitted', currentStage: '已提交', nextStep: '等待平台审核' });
  });

  afterEach(() => {
    cleanup();
    vi.mocked(fetchRefunds).mockReset();
    vi.mocked(createRefund).mockReset();
  });

  it('renders refunds as a semantic list and shows current stage plus next step for each status', async () => {
    render(<RefundSheet orders={mockOrders()} />);

    expect(await screen.findByRole('list', { name: '退款列表' })).toBeInTheDocument();
    const item = screen.getByRole('listitem', { name: /ORD-001/ });
    expect(item).toHaveTextContent('当前阶段：平台审核中');
    expect(item).toHaveTextContent('下一步：审核通过后进入退款');
  });

  it('退款关联资源和订单在列表中可点击进入', async () => {
    render(<RefundSheet orders={mockOrders()} />);

    const item = await screen.findByRole('listitem', { name: /ORD-001/ });
    expect(item.querySelector('a[href="/resources/res-a"]')).toHaveTextContent(/关联资源.*已购资源 A/);
    expect(item.querySelector('a[href="/orders/ORD-001"]')).toHaveTextContent(/关联订单.*ORD-001/);
  });

  it('退款资源选择器支持搜索并按订单选择', async () => {
    const user = userEvent.setup();
    render(<RefundSheet orders={mockOrders()} />);

    await user.click(screen.getByRole('button', { name: /选择退款资源/ }));
    await user.type(screen.getByLabelText('搜索资源或订单号'), '已购资源 A');
    await user.click(screen.getByRole('option', { name: /已购资源 A/ }));
    expect(screen.getByRole('button', { name: /选择退款资源/ })).toHaveTextContent('已购资源 A');
  });

  // RED: RefundSheet requires selecting an order before submit
  it('未选择订单时不能提交退款申请', async () => {
    const user = userEvent.setup();
    render(<RefundSheet orders={mockOrders()} />);

    await user.type(screen.getByLabelText('退款原因'), '测试原因');
    await user.type(screen.getByLabelText('详细说明'), '测试说明');
    await user.click(screen.getByRole('button', { name: '提交退款申请' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('请选择要退款的订单');
    expect(createRefund).not.toHaveBeenCalled();
  });

  it('退款资源选择器只展示已支付订单', async () => {
    const user = userEvent.setup();
    render(<RefundSheet orders={mockOrders()} />);

    await user.click(screen.getByRole('button', { name: /选择退款资源/ }));
    const options = within(screen.getByRole('listbox', { name: '已购资源' })).getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent('已购资源 A');
    expect(options[1]).toHaveTextContent('已购资源 B');
    expect(screen.queryByText('待支付订单')).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /已购资源 A/ }));
  });

  it('guards blank reason/detail and does not call the create api', async () => {
    const user = userEvent.setup();
    render(<RefundSheet orders={mockOrders()} />);

    await user.click(screen.getByRole('button', { name: /选择退款资源/ }));
    await user.click(screen.getByRole('option', { name: /已购资源 B/ }));
    await user.click(screen.getByRole('button', { name: '提交退款申请' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('请输入订单号、退款原因和详细说明');
    expect(createRefund).not.toHaveBeenCalled();
  });

  it('submits a refund once, refreshes the list, and clears the form', async () => {
    const user = userEvent.setup();
    let resolveSubmit: (value: unknown) => void = () => undefined;
    vi.mocked(createRefund).mockReturnValueOnce(new Promise((resolve) => { resolveSubmit = resolve; }));
    render(<RefundSheet orders={mockOrders()} />);

    await user.click(screen.getByRole('button', { name: /选择退款资源/ }));
    await user.click(screen.getByRole('option', { name: /已购资源 B/ }));
    await user.type(screen.getByLabelText('退款原因'), '重复购买');
    await user.type(screen.getByLabelText('详细说明'), '同一资源重复购买需要退款');
    const button = screen.getByRole('button', { name: '提交退款申请' });
    await user.click(button);
    await user.click(button);
    resolveSubmit({ id: 2, orderNo: 'ORD-002', reason: '重复购买', status: 'Submitted', currentStage: '已提交', nextStep: '等待平台审核' });

    await waitFor(() => expect(createRefund).toHaveBeenCalledTimes(1));
    expect(createRefund).toHaveBeenCalledWith({ orderNo: 'ORD-002', reason: '重复购买', detail: '同一资源重复购买需要退款' });
    await waitFor(() => expect(fetchRefunds).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText('详细说明')).toHaveValue('');
  });

  it('renders refreshed refunds after submit when initial refunds were provided by dashboard', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchRefunds).mockResolvedValueOnce([
      { id: 3, refundNo: 'RF-NEW', orderNo: 'ORD-NEW', reason: '刷新后的退款', status: 'Submitted', currentStage: '已提交', nextStep: '等待平台审核' },
    ]);
    render(<RefundSheet orders={mockOrders()} initialRefunds={[
      { id: 1, refundNo: 'RF-OLD', orderNo: 'ORD-OLD', reason: '旧退款', status: 'Reviewing', currentStage: '平台审核中', nextStep: '审核通过后进入退款' },
    ]} />);

    await user.click(screen.getByRole('button', { name: /选择退款资源/ }));
    await user.click(screen.getByRole('option', { name: /已购资源 B/ }));
    await user.type(screen.getByLabelText('退款原因'), '刷新后的退款');
    await user.type(screen.getByLabelText('详细说明'), '提交后应展示刷新结果');
    await user.click(screen.getByRole('button', { name: '提交退款申请' }));

    await waitFor(() => expect(fetchRefunds).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('刷新后的退款')).toBeInTheDocument();
    expect(screen.queryByText('旧退款')).not.toBeInTheDocument();
  });

  it('keeps created refund visible and shows refresh warning when post-submit refresh fails', async () => {
    const user = userEvent.setup();
    vi.mocked(createRefund).mockResolvedValueOnce({ id: 4, refundNo: 'RF-CREATED', orderNo: 'ORD-CREATED', reason: '已创建退款', status: 'Submitted', currentStage: '已提交', nextStep: '等待平台审核' });
    vi.mocked(fetchRefunds).mockRejectedValueOnce(new Error('refresh failed'));
    render(<RefundSheet orders={mockOrders()} initialRefunds={[]} />);

    await user.click(screen.getByRole('button', { name: /选择退款资源/ }));
    await user.click(screen.getByRole('option', { name: /已购资源 B/ }));
    await user.type(screen.getByLabelText('退款原因'), '已创建退款');
    await user.type(screen.getByLabelText('详细说明'), '创建成功但刷新失败');
    await user.click(screen.getByRole('button', { name: '提交退款申请' }));

    expect(await screen.findByText('已创建退款')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('退款申请已提交，列表刷新失败，请稍后手动刷新');
    expect(screen.queryByText('退款申请提交失败，请稍后重试')).not.toBeInTheDocument();
    expect(screen.getByLabelText('详细说明')).toHaveValue('');
  });

  it('shows a visible error and keeps form data when submission fails', async () => {
    const user = userEvent.setup();
    vi.mocked(createRefund).mockRejectedValueOnce(new Error('network'));
    render(<RefundSheet orders={mockOrders()} />);

    await user.click(screen.getByRole('button', { name: /选择退款资源/ }));
    await user.click(screen.getByRole('option', { name: /已购资源 B/ }));
    await user.type(screen.getByLabelText('退款原因'), '资源不符');
    await user.type(screen.getByLabelText('详细说明'), '演示描述和交付内容不一致');
    await user.click(screen.getByRole('button', { name: '提交退款申请' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('退款申请提交失败，请稍后重试');
    expect(screen.getByLabelText('退款原因')).toHaveValue('资源不符');
    expect(screen.getByLabelText('详细说明')).toHaveValue('演示描述和交付内容不一致');
  });
});
