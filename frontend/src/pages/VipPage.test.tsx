import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAccountSummary } from '../entities/account/api';
import { createMembershipOrder, fetchMembershipPaymentChannels, fetchMembershipPlans, payMembershipOrder } from '../entities/membership/api';
import type { MembershipOrder, MembershipPlan, PaymentChannel, MembershipPaymentResult } from '../entities/membership/types';
import { getUserSession } from '../features/auth/authStore';
import { fetchOrderStatus, payResourceOrder } from '../features/purchase/orderApi';
import { fetchCheckoutCoupons } from '../entities/coupon/api';
import VipPage from './VipPage';

vi.mock('../features/auth/authStore', () => ({
  getUserSession: vi.fn(),
}));

const mockedGetUserSession = vi.mocked(getUserSession);

vi.mock('../entities/account/api', () => ({
  fetchAccountSummary: vi.fn(),
}));

vi.mock('../entities/membership/api', () => ({
  fetchMembershipPlans: vi.fn(),
  fetchMembershipPaymentChannels: vi.fn(),
  createMembershipOrder: vi.fn(),
  payMembershipOrder: vi.fn(),
}));

vi.mock('../features/purchase/orderApi', () => ({
  payResourceOrder: vi.fn(),
  fetchOrderStatus: vi.fn(),
  syncOrderLocation: vi.fn(),
}));

vi.mock('../entities/coupon/api', () => ({
  fetchCheckoutCoupons: vi.fn(),
}));

const mockedFetchAccountSummary = vi.mocked(fetchAccountSummary);
const mockedFetchMembershipPlans = vi.mocked(fetchMembershipPlans);
const mockedFetchMembershipPaymentChannels = vi.mocked(fetchMembershipPaymentChannels);
const mockedCreateMembershipOrder = vi.mocked(createMembershipOrder);
const mockedPayMembershipOrder = vi.mocked(payMembershipOrder);
const mockedPayResourceOrder = vi.mocked(payResourceOrder);
const mockedFetchOrderStatus = vi.mocked(fetchOrderStatus);
const mockedFetchCheckoutCoupons = vi.mocked(fetchCheckoutCoupons);

function createPlans(): MembershipPlan[] {
  return [
    {
      id: 1,
      name: '月度会员',
      slug: 'monthly',
      durationDays: 30,
      price: 39,
      discountRate: 0.25,
      description: '适合短期体验会员权益',
      isLifetime: false,
    },
    {
      id: 2,
      name: '年度会员',
      slug: 'yearly',
      durationDays: 365,
      price: 199,
      discountRate: 0.4,
      description: '推荐长期使用者订阅',
      isLifetime: false,
      badge: '推荐',
    },
    {
      id: 3,
      name: '终身VIP',
      slug: 'lifetime-vip',
      durationDays: 0,
      price: 399,
      discountRate: 0.4,
      description: 'VIP 专区资源 0 元领取',
      isLifetime: true,
      badge: '超值',
    },
  ];
}

function createChannels(): PaymentChannel[] {
  return [
    {
      id: 1,
      name: '支付宝',
      code: 'alipay',
      provider: 'mock',
      sortOrder: 1,
      isActive: true,
      supportsResource: true,
      supportsMembership: true,
      createdAt: '2026-05-21T00:00:00Z',
    },
  ];
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}

function LoginProbe() {
  const location = useLocation();
  return <div>login from={location.state?.from || (location.pathname + location.search) || location.pathname}</div>;
}

function DashboardProbe() {
  const location = useLocation();
  return <div>dashboard search={location.search}</div>;
}

function renderVipPage() {
  return render(
    <MemoryRouter initialEntries={['/vip']}>
      <Routes>
        <Route path="/vip" element={<VipPage />} />
        <Route path="/dashboard" element={<DashboardProbe />} />
        <Route path="/login" element={<LoginProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function findYearlyCta() {
  const yearlyPlan = await screen.findByTestId('membership-plan-yearly');
  return within(yearlyPlan).getByRole('button', { name: '立即开通' });
}

describe('VipPage', () => {
  beforeEach(() => {
    window.localStorage.setItem('shiyuan_location_consent', 'rejected');
    mockedFetchAccountSummary.mockReset();
    mockedFetchCheckoutCoupons.mockReset();
    mockedFetchCheckoutCoupons.mockResolvedValue({
      orderType: 'Membership',
      baseAmount: 199,
      items: [],
      totalCount: 0,
      availableCount: 0,
      hasAnyCoupons: false,
    });
    mockedFetchMembershipPlans.mockReset();
    mockedFetchMembershipPaymentChannels.mockReset();
    mockedCreateMembershipOrder.mockReset();
    mockedPayMembershipOrder.mockReset();
    mockedFetchOrderStatus.mockReset();
    mockedPayResourceOrder.mockReset();
    mockedGetUserSession.mockReset();
    mockedFetchAccountSummary.mockResolvedValue({
      profile: { id: 1, name: 'Test User', email: 'test@example.com' },
      stats: { orders: 0, favorites: 0, messages: 0 },
      membership: { active: false },
    });
    mockedFetchMembershipPlans.mockResolvedValue(createPlans());
    mockedFetchMembershipPaymentChannels.mockResolvedValue(createChannels());
    // Default: logged in
    mockedGetUserSession.mockReturnValue({ token: 'test-token', user: { id: 1, role: 'User', name: 'Test User' } });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders membership rules, plan cards, and the lifetime scope note', async () => {
    renderVipPage();

    expect(await screen.findByRole('heading', { name: '会员规则先写清楚' })).toBeInTheDocument();
    expect(screen.getByText(/体验\/包月\/终身均享会员折扣，当前最高减免 40%/)).toBeInTheDocument();

    const rules = screen.getByRole('region', { name: '会员权益' });
    expect(within(rules).getByText('会员折扣')).toBeInTheDocument();
    expect(within(rules).getByText('终身专区')).toBeInTheDocument();
    expect(within(rules).getByText(/每日限免费领取 2 个，每月最多 8 个，每月 1 日重置额度/)).toBeInTheDocument();
    expect(within(rules).getByText('寄售除外')).toBeInTheDocument();
    expect(within(rules).getByText('交付规则')).toBeInTheDocument();

    const plans = screen.getByRole('region', { name: '会员套餐' });
    expect(within(plans).getByText('月度会员')).toBeInTheDocument();
    expect(within(plans).getByText('年度会员')).toBeInTheDocument();
    expect(within(within(plans).getByTestId('membership-plan-monthly')).getByText('会员最高减免 25%（约 7.5 折）')).toBeInTheDocument();
    expect(within(within(plans).getByTestId('membership-plan-yearly')).getByText('会员最高减免 40%（约 6 折）')).toBeInTheDocument();
    expect(within(within(plans).getByTestId('membership-plan-lifetime-vip')).getByText('VIP 专区每日免费领取 2 个（每月最多 8 个） · 其它资源最高减免 40%（约 6 折）')).toBeInTheDocument();
    expect(within(within(plans).getByTestId('membership-plan-yearly')).getByRole('button', { name: '立即开通' })).toBeInTheDocument();
  });

  it('marks the recommended plan with a gold/recommended style class instead of a full gold fill', async () => {
    renderVipPage();

    const recommendedPlan = await screen.findByTestId('membership-plan-yearly');
    expect(recommendedPlan).toHaveClass('membership-plan-card--recommended');
    expect(recommendedPlan).toHaveClass('membership-plan-card--gold-border');
    expect(recommendedPlan).not.toHaveClass('membership-plan-card--gold-filled');
  });

  it('keeps membership plans browsable when payment channels fail to load', async () => {
    mockedFetchMembershipPaymentChannels.mockRejectedValueOnce(new Error('channels unavailable'));

    renderVipPage();

    expect(await screen.findByRole('heading', { name: '会员规则先写清楚' })).toBeInTheDocument();
    expect(await findYearlyCta()).toBeInTheDocument();
    expect(screen.queryByText('会员信息加载失败，请稍后重试')).not.toBeInTheDocument();
  });

  it('filters inactive and non-membership payment channels in the purchase sheet', async () => {
    const user = userEvent.setup();
    mockedFetchMembershipPaymentChannels.mockResolvedValueOnce([
      ...createChannels(),
      {
        id: 2,
        name: '停用渠道',
        code: 'disabled-pay',
        provider: 'mock',
        sortOrder: 2,
        isActive: false,
        supportsResource: true,
        supportsMembership: true,
        createdAt: '2026-05-21T00:00:00Z',
      },
      {
        id: 3,
        name: '资源专用',
        code: 'resource-only',
        provider: 'mock',
        sortOrder: 3,
        isActive: true,
        supportsResource: true,
        supportsMembership: false,
        createdAt: '2026-05-21T00:00:00Z',
      },
    ]);

    renderVipPage();

    await user.click(await findYearlyCta());

    const dialog = await screen.findByRole('dialog', { name: '确认会员订阅' });
    expect(within(dialog).getByText('支付宝')).toBeInTheDocument();
    expect(within(dialog).queryByText('停用渠道')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('资源专用')).not.toBeInTheDocument();
  });

  it('selects a coupon from the wallet and passes its code to createMembershipOrder', async () => {
    const user = userEvent.setup();
    mockedFetchCheckoutCoupons.mockResolvedValue({
      orderType: 'Membership',
      baseAmount: 199,
      items: [{
        id: 11,
        couponId: 1,
        name: '年度立减券',
        code: 'VIP2026',
        discountType: 'FixedAmount',
        discountValue: 20,
        discountLabel: '减 20 星币',
        minimumOrderAmount: 0,
        scopeText: '会员订单',
        status: 'available',
        available: true,
        discountAmount: 20,
        payableAmount: 179,
      }],
      totalCount: 1,
      availableCount: 1,
      hasAnyCoupons: true,
    });
    mockedCreateMembershipOrder.mockResolvedValueOnce({
      orderNo: 'VIP-ORDER-001',
      payableAmount: 179,
      couponCode: 'VIP2026',
      status: 'pending',
      title: '年度会员',
    });

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '选择优惠券' }));
    await user.click(await screen.findByRole('button', { name: /年度立减券/ }));
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));

    await waitFor(() => {
      expect(mockedCreateMembershipOrder).toHaveBeenCalledWith(expect.objectContaining({ planId: 2, couponCode: 'VIP2026', clientRequestId: expect.any(String) }));
    });
  });

  it('omits couponCode when no coupon is selected', async () => {
    const user = userEvent.setup();
    mockedFetchCheckoutCoupons.mockResolvedValue({
      orderType: 'Membership',
      baseAmount: 199,
      items: [],
      totalCount: 0,
      availableCount: 0,
      hasAnyCoupons: false,
    });
    mockedCreateMembershipOrder.mockResolvedValueOnce({
      orderNo: 'VIP-ORDER-TRIM',
      payableAmount: 199,
      status: 'pending',
      title: '年度会员',
    });

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));

    await waitFor(() => {
      expect(mockedCreateMembershipOrder).toHaveBeenCalledWith(expect.objectContaining({ planId: 2, clientRequestId: expect.any(String) }));
    });
    expect(mockedCreateMembershipOrder.mock.calls.at(-1)?.[0]).not.toHaveProperty('couponCode');
  });

  it('shows order errors and clears them after closing and reopening purchase sheet', async () => {
    const user = userEvent.setup();
    mockedCreateMembershipOrder.mockRejectedValueOnce(new Error('create failed'));

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('请求失败，请稍后重试');
    await user.click(screen.getByRole('button', { name: '关闭弹层' }));
    await user.click(await findYearlyCta());

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('prevents duplicate order submissions while an order is being created', async () => {
    const user = userEvent.setup();
    const deferredOrder = createDeferred<MembershipOrder>();
    mockedCreateMembershipOrder.mockReturnValueOnce(deferredOrder.promise);

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));
    await user.click(screen.getByRole('button', { name: '下单中...' }));

    expect(mockedCreateMembershipOrder).toHaveBeenCalledTimes(1);
    deferredOrder.resolve({ orderNo: 'VIP-ORDER-DEDUP', payableAmount: 199, status: 'pending', title: '年度会员' });
    await screen.findByRole('button', { name: '确认支付' });
  });

  it('navigates to dashboard membership tab after successful payment', async () => {
    const user = userEvent.setup();
    mockedCreateMembershipOrder.mockResolvedValueOnce({
      orderNo: 'VIP-ORDER-002',
      payableAmount: 199,
      status: 'pending',
      title: '年度会员',
    });
    mockedPayMembershipOrder.mockResolvedValueOnce({ paid: true, orderNo: 'VIP-ORDER-002' });
    mockedPayResourceOrder.mockResolvedValueOnce({ paid: true, orderNo: 'VIP-ORDER-002' });

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(await screen.findByText('dashboard search=?tab=membership')).toBeInTheDocument();
    expect(mockedPayMembershipOrder).toHaveBeenCalledWith('VIP-ORDER-002');
    expect(mockedPayResourceOrder).not.toHaveBeenCalled();
  });

  it('does not navigate when membership payment returns paid false with failed status', async () => {
    const user = userEvent.setup();
    mockedCreateMembershipOrder.mockResolvedValueOnce({
      orderNo: 'VIP-ORDER-FAILED',
      payableAmount: 199,
      status: 'pending',
      title: '年度会员',
    });
    mockedPayMembershipOrder.mockResolvedValueOnce({ paid: false, orderNo: 'VIP-ORDER-FAILED', status: 'failed' });

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('支付失败，请确认后重试');
    expect(screen.queryByText(/dashboard search=/)).not.toBeInTheDocument();
  });

  it('does not navigate when membership payment returns conflicting paid false and Paid status', async () => {
    const user = userEvent.setup();
    mockedCreateMembershipOrder.mockResolvedValueOnce({
      orderNo: 'VIP-ORDER-CONFLICT',
      payableAmount: 199,
      status: 'pending',
      title: '年度会员',
    });
    mockedPayMembershipOrder.mockResolvedValueOnce({ paid: false, orderNo: 'VIP-ORDER-CONFLICT', status: 'Paid' });

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('支付失败，请确认后重试');
    expect(screen.queryByText(/dashboard search=/)).not.toBeInTheDocument();
  });

  it('does not navigate when membership payment result order number differs from the current order', async () => {
    const user = userEvent.setup();
    mockedCreateMembershipOrder.mockResolvedValueOnce({
      orderNo: 'VIP-ORDER-CURRENT',
      payableAmount: 199,
      status: 'pending',
      title: '年度会员',
    });
    mockedPayMembershipOrder.mockResolvedValueOnce({ paid: true, orderNo: 'VIP-ORDER-OTHER', status: 'paid' });

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('支付结果订单不一致，请刷新后重试');
    expect(screen.queryByText(/dashboard search=/)).not.toBeInTheDocument();
  });

  it('prevents duplicate payment confirmations while payment is in progress', async () => {
    const user = userEvent.setup();
    const deferredPayment = createDeferred<MembershipPaymentResult>();
    mockedCreateMembershipOrder.mockResolvedValueOnce({
      orderNo: 'VIP-ORDER-PAY-DEDUP',
      payableAmount: 199,
      status: 'pending',
      title: '年度会员',
    });
    mockedPayMembershipOrder.mockReturnValueOnce(deferredPayment.promise);

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));
    await user.click(screen.getByRole('button', { name: '支付中...' }));

    expect(mockedPayMembershipOrder).toHaveBeenCalledTimes(1);
    deferredPayment.resolve({ paid: true, orderNo: 'VIP-ORDER-PAY-DEDUP' });
    expect(await screen.findByText('dashboard search=?tab=membership')).toBeInTheDocument();
  });

  it('shows membership-specific payment notice without resource delivery copy', async () => {
    const user = userEvent.setup();
    mockedCreateMembershipOrder.mockResolvedValueOnce({
      orderNo: 'VIP-ORDER-003',
      payableAmount: 199,
      status: 'pending',
      title: '年度会员',
    });

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));

    expect(await screen.findByText('请确认订单信息，支付成功后将跳转个人中心查看会员状态。')).toBeInTheDocument();
    expect(screen.queryByText(/资源交付/)).not.toBeInTheDocument();
  });
  it('displays backend error message when membership payment fails', async () => {
    const user = userEvent.setup();
    mockedCreateMembershipOrder.mockResolvedValueOnce({
      orderNo: 'VIP-BACKEND-ERR',
      payableAmount: 199,
      status: 'pending',
      title: '年度会员',
    });
    mockedPayMembershipOrder.mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { message: '星星余额不足，请先充值或使用演示账号' } },
    });

    renderVipPage();

    await user.click(await findYearlyCta());
    await user.click(await screen.findByRole('button', { name: '提交会员订单' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('星星余额不足，请先充值或使用演示账号');
  });

  it('labels renewal and upgrade actions for an active monthly member', async () => {
    mockedFetchAccountSummary.mockResolvedValueOnce({
      profile: { id: 1, name: 'Test User', email: 'test@example.com' },
      stats: { orders: 0, favorites: 0, messages: 0 },
      membership: { active: true, planName: '月度会员', isLifetime: false, expiresAt: '2026-12-31T00:00:00Z' },
    });
    renderVipPage();

    const monthlyPlan = await screen.findByTestId('membership-plan-monthly');
    const yearlyPlan = await screen.findByTestId('membership-plan-yearly');
    expect(within(monthlyPlan).getByRole('button', { name: '续费' })).toBeInTheDocument();
    expect(within(yearlyPlan).getByRole('button', { name: '升级' })).toBeInTheDocument();
    expect(screen.getByText(/当前会员：月度会员/)).toBeInTheDocument();
  });

  it('disables plan purchase and explains lifetime scope for an active lifetime member', async () => {
    mockedFetchAccountSummary.mockResolvedValueOnce({
      profile: { id: 1, name: 'Test User', email: 'test@example.com' },
      stats: { orders: 0, favorites: 0, messages: 0 },
      membership: { active: true, planName: '终身VIP', isLifetime: true },
    });
    renderVipPage();

    expect(await screen.findByText('已开通终身会员，无需重复购买')).toBeInTheDocument();
    const yearlyPlan = await screen.findByTestId('membership-plan-yearly');
    expect(within(yearlyPlan).getByRole('button', { name: '已开通终身会员' })).toBeDisabled();
  });

  it('redirects to login with vip redirect param when unauthenticated user clicks purchase button', async () => {
    mockedGetUserSession.mockReturnValue(null);
    const user = userEvent.setup();

    renderVipPage();

    await user.click(await findYearlyCta());

    // Should navigate to /login?redirect=/vip so user returns to vip page after login
    expect(await screen.findByText(/login from=.*redirect.*vip/)).toBeInTheDocument();
  });
});
