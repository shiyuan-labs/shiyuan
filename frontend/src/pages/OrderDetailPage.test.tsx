import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { http } from '../shared/api/http';
import OrderDetailPage from './OrderDetailPage';
import { payResourceOrder } from '../features/purchase/orderApi';
import { fetchMembershipPlans, payMembershipOrder } from '../entities/membership/api';
import { fetchRefunds } from '../entities/support/api';

vi.mock('../shared/api/http', () => ({
  http: {
    get: vi.fn(),
  },
}));

vi.mock('../features/purchase/orderApi', () => ({
  payResourceOrder: vi.fn(),
}));

vi.mock('../entities/membership/api', () => ({
  payMembershipOrder: vi.fn(),
  fetchMembershipPlans: vi.fn(),
}));

vi.mock('../entities/support/api', () => ({
  fetchRefunds: vi.fn(),
  refundStatusLabel: (status: string) => status,
}));

const mockedPayResourceOrder = vi.mocked(payResourceOrder);
const mockedPayMembershipOrder = vi.mocked(payMembershipOrder);
const mockedFetchMembershipPlans = vi.mocked(fetchMembershipPlans);

describe('OrderDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(http.get).mockReset();
    vi.mocked(fetchRefunds).mockReset();
    vi.mocked(fetchRefunds).mockResolvedValue([]);
    mockedFetchMembershipPlans.mockResolvedValue([
      { id: 1, name: '体验VIP', slug: 'trial', durationDays: 7, price: 29, discountRate: 0.15, isLifetime: false },
      { id: 2, name: '包月VIP', slug: 'monthly', durationDays: 30, price: 89, discountRate: 0.25, isLifetime: false },
      { id: 3, name: '终身VIP', slug: 'lifetime', durationDays: 0, price: 399, discountRate: 0.4, isLifetime: true },
    ]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows resource link for a resource order with resourceSlug', async () => {
    const mockOrders = [
      {
        orderNo: 'R-TEST-001',
        title: '测试资源订单',
        status: 'Paid',
        payableAmount: 39,
        createdAt: '2026-05-20',
        resourceSlug: 'test-resource-slug',
        type: 'Resource',
      },
    ];

    (http.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockOrders });

    render(
      <MemoryRouter initialEntries={['/orders/R-TEST-001']}>
        <Routes>
          <Route path="/orders/:orderNo" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /查看资源详情/ })).toBeInTheDocument();
    });
  });

  it('shows original price, member price and coupon discount on a paid order', async () => {
    const user = userEvent.setup();
    const mockOrders = [
      {
        orderNo: 'R-COUPON-001',
        title: '使用优惠券的资源',
        status: 'Paid',
        originalAmount: 199,
        memberPrice: 149,
        discountAmount: 110,
        couponDiscountAmount: 10,
        couponCode: 'NEW10',
        couponName: '新人券',
        payableAmount: 89,
        createdAt: '2026-05-20',
        type: 'Resource',
      },
    ];

    (http.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockOrders });

    render(
      <MemoryRouter initialEntries={['/orders/R-COUPON-001']}>
        <Routes>
          <Route path="/orders/:orderNo" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('优惠券减免')).toBeInTheDocument();
    expect(screen.getByText('原价')).toBeInTheDocument();
    expect(screen.getByText('199 星币')).toBeInTheDocument();
    expect(screen.getByText('最低会员价')).toBeInTheDocument();
    expect(screen.getByText('149 星币')).toBeInTheDocument();
    expect(screen.getByText('-10 星币')).toBeInTheDocument();
    expect(screen.getByText('新人券（NEW10）')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '查看各档位会员价' }));
    const tooltip = await screen.findByRole('tooltip');
    expect(within(tooltip).getByText('体验VIP')).toBeInTheDocument();
    expect(within(tooltip).getByText('169 星币')).toBeInTheDocument();
    expect(within(tooltip).getByText('包月VIP')).toBeInTheDocument();
    expect(within(tooltip).getAllByText('149 星币').length).toBeGreaterThan(0);
  });

  it('shows the resource usage reminder on non-after-sales order states', async () => {
    const mockOrders = [
      {
        orderNo: 'R-NOTICE-001',
        title: '资源提醒测试',
        status: 'Paid',
        payableAmount: 39,
        createdAt: '2026-05-20',
        type: 'Resource',
      },
    ];
    (http.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockOrders });

    render(
      <MemoryRouter initialEntries={['/orders/R-NOTICE-001']}>
        <Routes>
          <Route path="/orders/:orderNo" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('资源使用提醒')).toBeInTheDocument();
    expect(screen.getByText(/24 小时内删除/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '侵权投诉' })).toHaveAttribute('href', '/legal/copyright');
  });

  it('shows immediate payment for a pending order and refreshes to paid', async () => {
    const user = userEvent.setup();
    const pending = {
      orderNo: 'R-PAY-001',
      title: '待支付资源',
      status: 'Pending',
      payableAmount: 368,
      createdAt: '2026-05-20T10:00:00',
      expiresAt: '2026-05-20T10:30:00',
      type: 'Resource',
    };
    const paid = { ...pending, status: 'Paid' };

    let currentOrders = [pending];
    (http.get as ReturnType<typeof vi.fn>).mockImplementation(() => Promise.resolve({ data: currentOrders }));
    mockedPayResourceOrder.mockImplementationOnce(async () => {
      currentOrders = [paid];
      return { orderNo: 'R-PAY-001', status: 'Paid' };
    });

    render(
      <MemoryRouter initialEntries={['/orders/R-PAY-001']}>
        <Routes>
          <Route path="/orders/:orderNo" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: '立即支付' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(mockedPayResourceOrder).toHaveBeenCalledWith('R-PAY-001');
    expect(mockedPayMembershipOrder).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('button', { name: '立即支付' })).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '取消订单' })).not.toBeInTheDocument();
  });

  it('shows resource links for a bundle order with multiple resources', async () => {
    const mockOrders = [
      {
        orderNo: 'B-TEST-001',
        title: '测试组合包订单',
        status: 'Paid',
        payableAmount: 199,
        createdAt: '2026-05-20',
        type: 'Bundle',
        resources: [
          { slug: 'resource-a', title: '资源 A' },
          { slug: 'resource-b', title: '资源 B' },
        ],
      },
    ];

    (http.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockOrders });

    render(
      <MemoryRouter initialEntries={['/orders/B-TEST-001']}>
        <Routes>
          <Route path="/orders/:orderNo" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: '资源 A' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '资源 B' })).toBeInTheDocument();
    });
  });

  it('displays order not found when orderNo does not match', async () => {
    const mockOrders = [
      {
        orderNo: 'OTHER-001',
        title: '其他订单',
        status: 'Paid',
      },
    ];

    (http.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockOrders });

    render(
      <MemoryRouter initialEntries={['/orders/NOT-FOUND']}>
        <Routes>
          <Route path="/orders/:orderNo" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      const notFoundElements = screen.getAllByText(/订单不存在/);
      expect(notFoundElements.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('shows refund entry on a paid order and opens the fixed-order refund sheet', async () => {
    const user = userEvent.setup();
    const mockOrders = [
      {
        orderNo: 'R-REFUND-001',
        title: '可退款资源',
        status: 'Paid',
        payableAmount: 88,
        createdAt: '2026-05-20',
        resourceSlug: 'refundable-resource',
        type: 'Resource',
      },
    ];
    (http.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockOrders });

    render(
      <MemoryRouter initialEntries={['/orders/R-REFUND-001']}>
        <Routes>
          <Route path="/orders/:orderNo" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const entry = await screen.findByRole('button', { name: '申请退款' });
    await user.click(entry);
    const dialog = await screen.findByRole('dialog', { name: '申请退款' });
    expect(within(dialog).getByText('申请退款的订单')).toBeInTheDocument();
    expect(within(dialog).getByText('R-REFUND-001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /选择退款资源/ })).not.toBeInTheDocument();
  });

  it('shows refund progress in the order detail and hides the apply action', async () => {
    const mockOrders = [
      {
        orderNo: 'R-REFUND-002',
        title: '退款中资源',
        status: 'Paid',
        payableAmount: 66,
        createdAt: '2026-05-20',
        type: 'Resource',
      },
    ];
    (http.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockOrders });
    vi.mocked(fetchRefunds).mockResolvedValue([
      {
        id: 9,
        refundNo: 'RF-009',
        orderNo: 'R-REFUND-002',
        reason: '资源无法交付',
        status: 'Pending',
        currentStage: '待审核',
        nextStep: '等待平台审核',
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/orders/R-REFUND-002']}>
        <Routes>
          <Route path="/orders/:orderNo" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('退款与售后')).toBeInTheDocument();
    expect(screen.queryByText('资源使用提醒')).not.toBeInTheDocument();
    expect(screen.getByText('待审核')).toBeInTheDocument();
    expect(screen.getByText('等待平台审核')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '申请退款' })).not.toBeInTheDocument();
  });

  it('splits comma-separated resourceSlug into resources list for bundle orders', async () => {
    const mockOrders = [
      {
        orderNo: 'B-TEST-002',
        title: '组合包（逗号分隔资源）',
        status: 'Paid',
        payableAmount: 299,
        createdAt: '2026-05-20',
        type: 'Bundle',
        resourceSlug: 'resource-x,resource-y,resource-z',
      },
    ];

    (http.get as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockOrders });

    render(
      <MemoryRouter initialEntries={['/orders/B-TEST-002']}>
        <Routes>
          <Route path="/orders/:orderNo" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'resource-x' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'resource-y' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'resource-z' })).toBeInTheDocument();
    });
  });
});
