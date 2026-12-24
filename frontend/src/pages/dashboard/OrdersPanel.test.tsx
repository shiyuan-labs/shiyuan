import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { OrdersPanel } from './OrdersPanel';

const orders = [
  {
    orderNo: 'R20260521001',
    title: 'React 实战资源包',
    amount: 129,
    originalAmount: 199,
    memberPrice: 149,
    status: 'PendingPayment' as const,
    createdAt: '2026-05-21 07:00',
  },
  {
    orderNo: 'R20260520002',
    title: '已支付资源',
    amount: 69,
    status: 'Paid' as const,
  },
];

describe('OrdersPanel', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders pending order and allows repayment', async () => {
    const user = userEvent.setup();
    const onPay = vi.fn();

    render(
      <MemoryRouter>
        <OrdersPanel orders={orders} onPay={onPay} />
      </MemoryRouter>
    );

    expect(screen.getByRole('list', { name: '订单列表' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('React 实战资源包')).toBeInTheDocument();
    expect(screen.getByText('待支付')).toBeInTheDocument();
    expect(screen.getByText(/原价 199 星币/)).toBeInTheDocument();
    expect(screen.getByText(/会员价 149 星币/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '补支付' }));

    expect(onPay).toHaveBeenCalledWith('R20260521001');
  });

  it('each order card has a link to the order detail page', () => {
    render(
      <MemoryRouter>
        <OrdersPanel orders={orders} onPay={vi.fn()} />
      </MemoryRouter>
    );

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    // Each listitem is now the <a> link wrapping the entire card
    expect(items[0]).toHaveAttribute('href', '/orders/R20260521001');
    expect(items[0]).toHaveTextContent('React 实战资源包');
    expect(items[1]).toHaveAttribute('href', '/orders/R20260520002');
    expect(items[1]).toHaveTextContent('已支付资源');
  });

  it('repayment button is independent from the detail link', () => {
    render(
      <MemoryRouter>
        <OrdersPanel orders={orders} onPay={vi.fn()} />
      </MemoryRouter>
    );

    // Only one pending order, so expect exactly one 补支付 button
    expect(screen.getByRole('button', { name: '补支付' })).toBeInTheDocument();
    // The listitem (link) wrapping the card must also exist
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveAttribute('href', '/orders/R20260521001');
  });

  it('renders the entire order item as a clickable link wrapping the card', () => {
    render(
      <MemoryRouter>
        <OrdersPanel orders={orders} onPay={vi.fn()} />
      </MemoryRouter>,
    );

    const items = screen.getAllByRole('listitem');
    // The listitem itself is the <a> link with the dashboard-page__item class
    expect(items[0].classList.contains('dashboard-page__item')).toBe(true);
    expect(items[0].classList.contains('dashboard-page__item--clickable')).toBe(true);
    expect(items[0]).toHaveTextContent('查看详情');
    expect(items[0].getAttribute('href')).toBe('/orders/R20260521001');
  });

  it('shows only the three newest orders and searches the full list in an overlay', async () => {
    const user = userEvent.setup();
    const manyOrders = Array.from({ length: 5 }, (_, index) => ({
      orderNo: `R-2026052${index}`,
      title: `订单资源 ${index}`,
      amount: 10 + index,
      status: 'Paid' as const,
      createdAt: `2026-05-2${index} 10:00:00`,
    }));

    render(
      <MemoryRouter>
        <OrdersPanel orders={manyOrders} onPay={vi.fn()} />
      </MemoryRouter>,
    );

    const previewItems = screen.getByRole('list', { name: '订单列表' }).querySelectorAll('[role="listitem"]');
    expect(previewItems).toHaveLength(3);
    expect(previewItems[0]).toHaveTextContent('订单资源 4');
    expect(previewItems[2]).toHaveTextContent('订单资源 2');

    await user.click(screen.getByRole('button', { name: /查看更多订单/ }));
    const dialog = await screen.findByRole('dialog', { name: '全部订单' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(5);

    await user.type(within(dialog).getByLabelText('搜索订单'), '订单资源 0');
    expect(within(dialog).getByText('订单资源 0')).toBeInTheDocument();
    expect(within(dialog).queryByText('订单资源 4')).not.toBeInTheDocument();
    expect(within(dialog).getByText(/共 1 条订单/)).toBeInTheDocument();
  });

  it('shows the payment deadline and cancels a pending order', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(
      <MemoryRouter>
        <OrdersPanel
          orders={[
            {
              orderNo: 'R-EXPIRE-001',
              title: '待取消订单',
              amount: 69,
              status: 'PendingPayment',
              createdAt: '2026-05-21T07:00:00',
              expiresAt: '2026-05-21T07:30:00',
              cancellable: true,
            },
          ]}
          onPay={vi.fn()}
          onCancel={onCancel}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/超时自动取消/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '取消订单' }));
    expect(onCancel).toHaveBeenCalledWith('R-EXPIRE-001');
  });
});
