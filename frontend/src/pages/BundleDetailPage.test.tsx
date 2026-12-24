import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBundleOrder, fetchBundleDetail, payBundleOrder, type BundleDetailPayload } from '../entities/bundle/api';
import { saveUserSession, clearUserSession } from '../features/auth/authStore';
import { fetchOrderStatus } from '../features/purchase/orderApi';
import BundleDetailPage from './BundleDetailPage';

vi.mock('../entities/bundle/api', () => ({
  fetchBundleDetail: vi.fn(),
  createBundleOrder: vi.fn(),
  payBundleOrder: vi.fn(),
}));

vi.mock('../features/purchase/orderApi', () => ({
  fetchOrderStatus: vi.fn(),
  syncOrderLocation: vi.fn(),
}));

const mockedFetchBundleDetail = vi.mocked(fetchBundleDetail);
const mockedCreateBundleOrder = vi.mocked(createBundleOrder);
const mockedPayBundleOrder = vi.mocked(payBundleOrder);
const mockedFetchOrderStatus = vi.mocked(fetchOrderStatus);

const detail: BundleDetailPayload = {
  bundle: {
    id: 1,
    title: '交易入门组合包',
    slug: 'starter/bundle 2026',
    summary: '新手资源集合',
    description: '从策略、风控到复盘的完整路径。',
    coverImage: 'https://example.com/starter.png',
    badge: '限时',
    ctaText: '一键购买',
    price: 399,
    memberPrice: 299,
    currentPrice: 299,
    resourceIds: [11, 12],
    sortOrder: 1,
    isFeatured: true,
    isActive: true,
    createdAt: '2026-05-21T00:00:00Z',
    purchased: false,
    savingsAmount: 120,
    includedResourceCount: 2,
  },
  resources: [
    { id: 11, slug: 'alpha/resource 1', title: 'Alpha 策略', price: 99, memberPrice: 79, coverUrl: 'https://example.com/a.png' },
    { id: 12, slug: 'risk-kit', title: '风控工具', price: 199 },
  ],
};

function renderDetail(initialPath = '/bundles/starter%2Fbundle%202026') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/bundles/:slug" element={<BundleDetailPage />} />
        <Route path="/login" element={<h2>登录页</h2>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function submitBundleOrder() {
  await userEvent.click(await screen.findByRole('button', { name: '提交订单' }));
}

describe('BundleDetailPage', () => {
  beforeEach(() => {
    mockedFetchBundleDetail.mockReset();
    mockedCreateBundleOrder.mockReset();
    mockedPayBundleOrder.mockReset();
    mockedFetchOrderStatus.mockReset();
    mockedFetchOrderStatus.mockResolvedValue({ orderNo: 'B-REJECT', status: 'Pending' });
    window.localStorage.clear();
    window.localStorage.setItem('shiyuan_location_consent', 'rejected');
  });

  afterEach(() => {
    clearUserSession();
    cleanup();
  });

  it('renders detail hero, description, metrics and included resources with encoded links', async () => {
    mockedFetchBundleDetail.mockResolvedValueOnce(detail);

    renderDetail();

    expect(screen.getByText('组合包加载中...')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '交易入门组合包' })).toBeInTheDocument();
    expect(screen.getByText('从策略、风控到复盘的完整路径。')).toBeInTheDocument();
    expect(screen.getByText('2 个资源')).toBeInTheDocument();
    const bundleMetrics = screen.getByLabelText('组合包信息');
    expect(within(bundleMetrics).getByText('120 星币')).toBeInTheDocument();
    expect(within(bundleMetrics).getByText('399 星币')).toBeInTheDocument();
    expect(screen.getAllByText('299 星币').length).toBeGreaterThan(0);
    const resourceList = screen.getByRole('list', { name: '包含资源' });
    expect(within(resourceList).getAllByRole('listitem')).toHaveLength(2);
    expect(within(resourceList).getByRole('link', { name: /Alpha 策略/ })).toHaveAttribute(
      'href',
      '/resources/alpha%2Fresource%201',
    );
    expect(mockedFetchBundleDetail).toHaveBeenCalledWith('starter/bundle 2026');
    expect(screen.queryByText('资源交付')).not.toBeInTheDocument();
    expect(screen.queryByText('后台')).not.toBeInTheDocument();
  });

  it('redirects anonymous purchase to login with encoded current path', async () => {
    mockedFetchBundleDetail.mockResolvedValueOnce(detail);

    renderDetail('/bundles/starter%2Fbundle%202026?coupon=B20');
    await userEvent.click(await screen.findByRole('button', { name: '一键购买' }));

    expect(await screen.findByRole('heading', { name: '登录页' })).toBeInTheDocument();
    expect(window.location.pathname).not.toBe('/admin');
  });

  it('creates bundle order and opens payment sheet for signed-in users, then shows success feedback', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce(detail);
    mockedCreateBundleOrder.mockResolvedValueOnce({ orderNo: 'B-001', payableAmount: 299, status: 'Pending' });
    mockedPayBundleOrder.mockResolvedValueOnce({ orderNo: 'B-001', paid: true, status: 'Paid' });

    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: '一键购买' }));
    await submitBundleOrder();

    expect(mockedCreateBundleOrder).toHaveBeenCalledWith(expect.objectContaining({ bundleId: 1, clientRequestId: expect.any(String) }));
    expect(await screen.findByText('订单号')).toBeInTheDocument();
    expect(screen.getByText('B-001')).toBeInTheDocument();
    expect(screen.getByText('支付成功后在当前页直接解锁组合包内全部资源。')).toBeInTheDocument();
    expect(screen.queryByText('资源交付')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '确认支付' }));

    await waitFor(() => expect(mockedPayBundleOrder).toHaveBeenCalledWith('B-001'));
    expect(await screen.findByRole('status')).toHaveTextContent('支付成功，组合包已解锁');
  });

  it('rejects failed, conflicting or mismatched payment responses without unlocking bundle', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });

    const rejectedResults = [
      { orderNo: 'B-001', paid: false, status: 'Paid' },
      { orderNo: 'B-001', paid: true, status: 'Failed' },
      { orderNo: 'OTHER-ORDER', paid: true, status: 'Paid' },
      { orderNo: 'B-001', status: 'Cancelled' },
    ];

    for (const result of rejectedResults) {
      cleanup();
      mockedFetchBundleDetail.mockReset();
      mockedCreateBundleOrder.mockReset();
      mockedPayBundleOrder.mockReset();
      mockedFetchBundleDetail.mockResolvedValueOnce(detail);
      mockedCreateBundleOrder.mockResolvedValueOnce({ orderNo: 'B-001', payableAmount: 299, status: 'Pending' });
      mockedPayBundleOrder.mockResolvedValueOnce(result);

      renderDetail();
      await userEvent.click(await screen.findByRole('button', { name: '一键购买' }));
      await submitBundleOrder();
      expect(await screen.findByText('B-001')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: '确认支付' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('支付失败，请确认后重试');
      expect(screen.getByText('B-001')).toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(screen.queryByText('已解锁')).not.toBeInTheDocument();
    }
  });

  it('keeps payment sheet open and shows an error when payment api rejects', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce(detail);
    mockedCreateBundleOrder.mockResolvedValueOnce({ orderNo: 'B-REJECT', payableAmount: 299, status: 'Pending' });
    mockedPayBundleOrder.mockRejectedValueOnce(new Error('network'));

    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: '一键购买' }));
    await submitBundleOrder();
    expect(await screen.findByText('B-REJECT')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '确认支付' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('支付失败，请确认后重试');
    expect(screen.getByText('B-REJECT')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('creates bundle order with coupon and ignores retired tracking query fields', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce(detail);
    mockedCreateBundleOrder.mockResolvedValueOnce({ orderNo: 'B-002', payableAmount: 299, status: 'Pending' });

    renderDetail(
      '/bundles/starter%2Fbundle%202026?coupon=BUNDLE20&utmChannelCode=wechat&utmSource=timeline&utmMedium=social&utmCampaign=spring&utmLandingPath=%2Fbundles%2Fstarter&experimentCode=bundle-cta&experimentVariant=B',
    );
    await userEvent.click(await screen.findByRole('button', { name: '一键购买' }));
    await submitBundleOrder();

    expect(mockedCreateBundleOrder).toHaveBeenCalledWith({
      bundleId: 1,
      couponCode: 'BUNDLE20',
      deviceModel: expect.any(String),
      deviceFingerprint: expect.any(String),
      locationConsent: false,
      clientRequestId: expect.any(String),
    });
  });

  it('trims coupon query values and ignores blank retired tracking fields', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce(detail);
    mockedCreateBundleOrder.mockResolvedValueOnce({ orderNo: 'B-003', payableAmount: 299, status: 'Pending' });

    renderDetail(
      '/bundles/starter%2Fbundle%202026?coupon=%20%20&couponCode=%20SAVE10%20&utmChannelCode=%20&utmSource=%20newsletter%20&utmMedium=&utmCampaign=%20spring%20&experimentCode=%20exp%20&experimentVariant=%20',
    );
    await userEvent.click(await screen.findByRole('button', { name: '一键购买' }));
    await submitBundleOrder();

    expect(mockedCreateBundleOrder).toHaveBeenCalledWith({
      bundleId: 1,
      couponCode: 'SAVE10',
      deviceModel: expect.any(String),
      deviceFingerprint: expect.any(String),
      locationConsent: false,
      clientRequestId: expect.any(String),
    });
  });

  it('reopens the existing payment sheet after closing it without creating another order', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce(detail);
    mockedCreateBundleOrder.mockResolvedValueOnce({ orderNo: 'B-REOPEN', payableAmount: 299, status: 'Pending' });

    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: '一键购买' }));
    await submitBundleOrder();
    expect(await screen.findByText('B-REOPEN')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '关闭弹层' }));
    expect(screen.queryByText('B-REOPEN')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '一键购买' }));

    expect(await screen.findByText('B-REOPEN')).toBeInTheDocument();
    expect(mockedCreateBundleOrder).toHaveBeenCalledTimes(1);
  });

  it('does not create duplicate orders for already purchased bundle', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce({ ...detail, bundle: { ...detail.bundle, purchased: true } });

    renderDetail();
    expect((await screen.findAllByText('已解锁')).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: '去已购查看' })).toHaveAttribute('href', '/library');
    expect(screen.queryByRole('link', { name: '查看资源' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '一键购买' })).not.toBeInTheDocument();
    expect(mockedCreateBundleOrder).not.toHaveBeenCalled();
  });

  it('guards rapid double click so only one bundle order is created', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce(detail);
    mockedCreateBundleOrder.mockResolvedValueOnce({ orderNo: 'B-DOUBLE', payableAmount: 299, status: 'Pending' });

    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: '一键购买' }));
    const submitButton = await screen.findByRole('button', { name: '提交订单' });
    await Promise.all([userEvent.click(submitButton), userEvent.click(submitButton)]);

    await waitFor(() => expect(mockedCreateBundleOrder).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('B-DOUBLE')).toBeInTheDocument();
  });

  it('closes old payment sheet and clears purchase state while slug switches', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });

    function NavigationHarness() {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => navigate('/bundles/second')}>切换组合包</button>
          <Routes>
            <Route path="/bundles/:slug" element={<BundleDetailPage />} />
          </Routes>
        </>
      );
    }

    mockedFetchBundleDetail
      .mockResolvedValueOnce(detail)
      .mockResolvedValueOnce({ ...detail, bundle: { ...detail.bundle, id: 2, title: '第二个组合包', slug: 'second' }, resources: [] });
    mockedCreateBundleOrder.mockResolvedValueOnce({ orderNo: 'B-OLD', payableAmount: 299, status: 'Pending' });
    mockedPayBundleOrder.mockResolvedValueOnce({ orderNo: 'B-OLD', paid: true, status: 'Paid' });

    render(
      <MemoryRouter initialEntries={['/bundles/starter']}>
        <NavigationHarness />
      </MemoryRouter>,
    );

    await userEvent.click(await screen.findByRole('button', { name: '一键购买' }));
    await submitBundleOrder();
    expect(await screen.findByText('B-OLD')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '确认支付' }));
    expect(await screen.findByRole('status')).toHaveTextContent('支付成功，组合包已解锁');
    await userEvent.click(screen.getByRole('button', { name: '继续浏览' }));

    await userEvent.click(screen.getByRole('button', { name: '切换组合包' }));

    expect(await screen.findByRole('heading', { name: '第二个组合包' })).toBeInTheDocument();
    expect(screen.queryByText('B-OLD')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText('已解锁')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '一键购买' })).toBeInTheDocument();
  });

  it('does not keep stale detail while slug switches', async () => {
    function NavigationHarness() {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => navigate('/bundles/second')}>切换组合包</button>
          <Routes>
            <Route path="/bundles/:slug" element={<BundleDetailPage />} />
          </Routes>
        </>
      );
    }

    let resolveSecond: (value: BundleDetailPayload) => void = () => undefined;
    mockedFetchBundleDetail
      .mockResolvedValueOnce(detail)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );

    render(
      <MemoryRouter initialEntries={['/bundles/starter']}>
        <NavigationHarness />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: '交易入门组合包' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '切换组合包' }));

    expect(screen.getByText('组合包加载中...')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '交易入门组合包' })).not.toBeInTheDocument();

    resolveSecond({ ...detail, bundle: { ...detail.bundle, id: 2, title: '第二个组合包', slug: 'second' }, resources: [] });
    expect(await screen.findByRole('heading', { name: '第二个组合包' })).toBeInTheDocument();
  });

  it('does not show redundant view-resources anchor in sticky bar when bundle is purchased', async () => {
    const purchasedDetail = {
      ...detail,
      bundle: { ...detail.bundle, purchased: true },
    };
    mockedFetchBundleDetail.mockResolvedValueOnce(purchasedDetail);

    renderDetail('/bundles/starter%2Fbundle%202026');

    expect(await screen.findByRole('heading', { name: '交易入门组合包' })).toBeInTheDocument();
    const stickyBar = screen.getByRole('region', { name: '组合包购买操作' });
    expect(within(stickyBar).queryByText('查看资源')).not.toBeInTheDocument();
  });

  it('offers a remaining-resource top-up when some bundle resources are already owned', async () => {
    mockedFetchBundleDetail.mockResolvedValueOnce({
      ...detail,
      bundle: {
        ...detail.bundle,
        hasPurchasedResource: true,
        ownedResourceCount: 1,
        remainingResourceCount: 1,
        remainingPrice: 199.5,
      },
      hasPurchasedResource: true,
      ownedResourceCount: 1,
      remainingResourceCount: 1,
      remainingPrice: 199.5,
    });

    renderDetail();

    expect(await screen.findByText(/1 个资源已购/)).toBeInTheDocument();
    expect(screen.getByText(/剩余 1 个资源需补差价 199.5 星币/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '补差价购买剩余资源' })).toBeInTheDocument();
    expect(screen.getAllByText('199.5 星币').length).toBeGreaterThan(0);
  });

  it('refreshes the bundle after paying the remaining-resource difference', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    const partial: BundleDetailPayload = {
      ...detail,
      bundle: {
        ...detail.bundle,
        hasPurchasedResource: true,
        ownedResourceCount: 1,
        remainingResourceCount: 1,
        remainingPrice: 149.5,
      },
      hasPurchasedResource: true,
      ownedResourceCount: 1,
      remainingResourceCount: 1,
      remainingPrice: 149.5,
    };
    const completed: BundleDetailPayload = {
      ...detail,
      bundle: { ...detail.bundle, purchased: true },
    };
    mockedFetchBundleDetail.mockResolvedValueOnce(partial).mockResolvedValueOnce(completed);
    mockedCreateBundleOrder.mockResolvedValueOnce({ orderNo: 'B-PART', payableAmount: 149.5, status: 'Pending' });
    mockedPayBundleOrder.mockResolvedValueOnce({ orderNo: 'B-PART', paid: true, status: 'Paid' });

    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: '补差价购买剩余资源' }));
    await userEvent.click(await screen.findByRole('button', { name: '提交订单' }));
    expect(await screen.findByText('B-PART')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(await screen.findByText('支付成功，组合包已解锁')).toBeInTheDocument();
    expect(mockedFetchBundleDetail).toHaveBeenCalledTimes(2);
    expect((await screen.findAllByText('已解锁')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: '补差价购买剩余资源' })).not.toBeInTheDocument();
  });

  it('deducts VIP-free bundle resources from the payable price', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce({
      ...detail,
      bundle: {
        ...detail.bundle,
        vipFreeResourceCount: 2,
        chargeableResourceCount: 1,
        remainingPrice: 157.04,
        vipFreeDeductedAmount: 241.96,
      },
      vipFreeResourceCount: 2,
      chargeableResourceCount: 1,
      remainingPrice: 157.04,
      vipFreeDeductedAmount: 241.96,
    });

    renderDetail();

    expect(await screen.findByText(/2 个资源会员免费/)).toBeInTheDocument();
    expect(screen.getByText(/已抵扣 241.96 星币/)).toBeInTheDocument();
    expect(screen.getByText(/剩余 1 个资源需支付 157.04 星币/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '会员抵扣后购买剩余资源' })).toBeInTheDocument();
    expect(screen.getAllByText('157.04 星币').length).toBeGreaterThan(0);
    expect(screen.getByText('-241.96 星币')).toBeInTheDocument();
  });

  it('offers a zero-yuan claim when every remaining resource is VIP-free', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce({
      ...detail,
      bundle: {
        ...detail.bundle,
        vipFreeResourceCount: 2,
        chargeableResourceCount: 0,
        remainingResourceCount: 2,
        remainingPrice: 0,
        vipFreeDeductedAmount: 299,
      },
      vipFreeResourceCount: 2,
      chargeableResourceCount: 0,
      remainingResourceCount: 2,
      remainingPrice: 0,
      vipFreeDeductedAmount: 299,
    });

    renderDetail();

    expect(await screen.findByText(/无需支付，可直接领取/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '0 星币领取组合包' })).toBeInTheDocument();
    expect(screen.getAllByText('0 星币').length).toBeGreaterThan(0);
  });

  it('shows tomorrow when the daily vip claim quota is exhausted for a free bundle', async () => {
    saveUserSession({ token: 'token', user: { id: 7, role: 'User', name: 'Alice' } });
    mockedFetchBundleDetail.mockResolvedValueOnce({
      ...detail,
      bundle: {
        ...detail.bundle,
        vipFreeResourceCount: 2,
        chargeableResourceCount: 0,
        remainingResourceCount: 2,
        remainingPrice: 0,
        vipFreeDeductedAmount: 299,
      },
      vipFreeResourceCount: 2,
      chargeableResourceCount: 0,
      remainingResourceCount: 2,
      remainingPrice: 0,
      vipFreeDeductedAmount: 299,
      vipClaimQuota: {
        dailyLimit: 2,
        monthlyLimit: 8,
        dailyUsed: 2,
        monthlyUsed: 3,
        dailyRemaining: 0,
        monthlyRemaining: 5,
      },
    });

    renderDetail();

    const buttons = await screen.findAllByRole('button', { name: '明日可领' });
    expect(buttons.length).toBeGreaterThan(0);
    buttons.forEach((button) => expect(button).toBeDisabled());
  });
});
