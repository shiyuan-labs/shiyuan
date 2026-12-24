import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchResourceDetail } from '../entities/resource/detailApi';
import type { ResourceDetailPayload } from '../entities/resource/detailApi';
import { createResourceOrder, openResourceDelivery, payResourceOrder, requestResourceDeliveryReissue } from '../features/purchase/orderApi';
import { http } from '../shared/api/http';
import { saveUserSession } from '../features/auth/authStore';
import ResourceDetailPage from './ResourceDetailPage';

vi.mock('../entities/resource/detailApi', () => ({
  fetchResourceDetail: vi.fn(),
}));

vi.mock('../features/purchase/orderApi', () => ({
  createResourceOrder: vi.fn(),
  payResourceOrder: vi.fn(),
  fetchOrderStatus: vi.fn(),
  syncOrderLocation: vi.fn(),
  openResourceDelivery: vi.fn(),
  requestResourceDeliveryReissue: vi.fn(),
}));

vi.mock('../shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn() },
  createApiError: (error: unknown) => ({
    status: 0,
    message: error instanceof Error ? error.message : '请求失败',
  }),
}));

const mockedFetchResourceDetail = vi.mocked(fetchResourceDetail);
const mockedCreateResourceOrder = vi.mocked(createResourceOrder);
const mockedPayResourceOrder = vi.mocked(payResourceOrder);
const mockedOpenResourceDelivery = vi.mocked(openResourceDelivery);
const mockedRequestResourceDeliveryReissue = vi.mocked(requestResourceDeliveryReissue);
const mockedHttpGet = vi.mocked(http.get);

function renderResourceDetail(initialPath = '/resources/demo-resource') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/resources/:slug" element={<ResourceDetailPage />} />
        <Route path="/login" element={<LoginProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function LoginProbe() {
  const location = useLocation();
  return <div>登录页 redirect={new URLSearchParams(location.search).get('redirect')}</div>;
}

function SlugSwitchHarness() {
  const navigate = useNavigate();

  return (
    <>
      <button type="button" onClick={() => navigate('/resources/new-resource')}>
        切换资源
      </button>
      <ResourceDetailPage />
    </>
  );
}

function renderSwitchableResourceDetail(initialPath = '/resources/old-resource') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/resources/:slug" element={<SlugSwitchHarness />} />
      </Routes>
    </MemoryRouter>,
  );
}


async function findStickyButton(name: string) {
  const region = await screen.findByRole('region', { name: '资源购买操作' });
  return within(region).findByRole('button', { name });
}

function createResourcePayload(overrides: Partial<ResourceDetailPayload['resource']> = {}): ResourceDetailPayload {
  return {
    resource: {
      id: 1,
      slug: 'demo-resource',
      title: '演示资源',
      summary: '用于验证资源详情首屏。',
      description: '这是一份完整的演示资源说明。',
      coverImage: 'https://example.com/cover.png',
      price: 99,
      memberPrice: 79,
      currentPrice: 99,
      canPurchase: true,
      inventory: { available: 5, capacity: 10 },
      category: { id: 10, name: '网站源码', slug: 'source-code' },
      tags: ['React', 'TypeScript'],
      views: 120,
      sales: 8,
      ...overrides,
    },
  };
}

describe('ResourceDetailPage', () => {
  beforeEach(() => {
    mockedFetchResourceDetail.mockReset();
    mockedCreateResourceOrder.mockReset();
    mockedPayResourceOrder.mockReset();
    mockedOpenResourceDelivery.mockReset();
    mockedRequestResourceDeliveryReissue.mockReset();
    mockedHttpGet.mockReset();
    mockedHttpGet.mockResolvedValue({ data: [] });
    saveUserSession({ token: '', user: { id: 1, role: 'User', name: '测试用户' } });
    window.localStorage.setItem('shiyuan_location_consent', 'rejected');
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('renders first-screen resource title, price, and sticky purchase CTA', async () => {
    mockedFetchResourceDetail.mockResolvedValueOnce(createResourcePayload());

    renderResourceDetail();

    expect(await screen.findByRole('heading', { name: '演示资源' })).toBeInTheDocument();
    const stickyCta = screen.getByRole('region', { name: '资源购买操作' });
    expect(screen.getByText('99', { selector: '.resource-detail-price-pair .price-pair__item--original .price__value' })).toBeInTheDocument();
    expect(screen.getByText('79', { selector: '.resource-detail-price-pair .price-pair__item--member .price__value' })).toBeInTheDocument();
    expect(within(stickyCta).getByRole('button', { name: '立即购买' })).toBeInTheDocument();
    expect(within(stickyCta).getByText('原价 99 星币')).toBeInTheDocument();
    expect(within(stickyCta).getByText('最低会员价 79 星币')).toBeInTheDocument();

    await waitFor(() => {
      expect(mockedFetchResourceDetail).toHaveBeenCalledWith('demo-resource');
    });
  });

  it('returns to the exact resource list page from the breadcrumb', async () => {
    mockedFetchResourceDetail.mockResolvedValueOnce(createResourcePayload());

    render(
      <MemoryRouter
        initialEntries={[{
          pathname: '/resources/demo-resource',
          state: { from: '/resources?category=web&page=12' },
        }]}
      >
        <Routes>
          <Route path="/resources/:slug" element={<ResourceDetailPage />} />
          <Route path="/resources" element={<div>资源列表</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: '演示资源' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '资源商城' })).toHaveAttribute('href', '/resources?category=web&page=12');
  });

  it('shows the aggregate rating when reviews exist', async () => {
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({ rating: { average: 4.6, count: 12 } }),
    );

    renderResourceDetail();

    expect(await screen.findByLabelText('评分 4.6，共 12 条评价')).toBeInTheDocument();
    expect(screen.getByText('12 条评价')).toBeInTheDocument();
  });

  it('renders version, file list, compatibility, changelog and previews', async () => {
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({
        version: '1.3.0',
        compatibility: '.NET 10 / PostgreSQL 16',
        changelog: '1.3.0 增加规格字段\n1.2.0 修复支付回调',
        fileList: ['src/app.tsx', 'src/api.ts'],
        previewImages: ['https://example.com/preview-1.png', 'https://example.com/preview-2.png'],
        updatedAt: '2026-10-31T08:00:00Z',
      }),
    );

    renderResourceDetail();

    expect(await screen.findByRole('heading', { name: '资源规格' })).toBeInTheDocument();
    expect(screen.getByText('1.3.0')).toBeInTheDocument();
    expect(screen.getByText('.NET 10 / PostgreSQL 16')).toBeInTheDocument();
    expect(screen.getByText('src/app.tsx')).toBeInTheDocument();
    expect(screen.getByText(/1.3.0 增加规格字段/)).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /预览图/ })).toHaveLength(2);
  });

  it('shows the computed lowest member price in the purchase CTA when no floor is configured', async () => {
    mockedHttpGet.mockImplementation(async (url: string) => ({
      data: url === '/membership/plans'
        ? [{
          id: 1,
          name: '包月VIP',
          slug: 'monthly',
          durationDays: 30,
          price: 26.9,
          discountRate: 0.25,
          maxDiscountRate: 0.25,
          isLifetime: false,
        }]
        : [],
    }) as never);
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({ price: 100, currentPrice: 100, memberPrice: undefined }),
    );

    renderResourceDetail();

    expect(await screen.findByRole('heading', { name: '演示资源' })).toBeInTheDocument();
    const stickyCta = screen.getByRole('region', { name: '资源购买操作' });
    expect(await within(stickyCta).findByText('最低会员价 75 星币')).toBeInTheDocument();
    expect(screen.getByText('75', { selector: '.resource-detail-price-pair .price-pair__item--member .price__value' })).toBeInTheDocument();
  });

  it('renders SEO FAQ items when configured', async () => {
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({
        faqItems: [
          { question: '支持二次开发吗？', answer: '支持，交付源码。' },
          { question: '如何交付？', answer: '支付后通过网盘交付。' },
        ],
      }),
    );

    renderResourceDetail();

    expect(await screen.findByText('常见问题')).toBeInTheDocument();
    expect(screen.getByText('支持二次开发吗？')).toBeInTheDocument();
    expect(screen.getByText('支付后通过网盘交付。')).toBeInTheDocument();
  });

  it('opens preview images in the fullscreen lightbox', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({
        previewImages: ['https://example.com/preview-1.png', 'https://example.com/preview-2.png'],
      }),
    );

    renderResourceDetail();

    await user.click(await screen.findByRole('button', { name: /放大查看.*预览图 1/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole('img', { name: /演示资源.*预览图 1/ })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '下一张' }));
    expect(within(dialog).getByRole('img', { name: /演示资源.*预览图 2/ })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '关闭预览' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the mobile purchase sheet from sticky CTA', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail.mockResolvedValueOnce(createResourcePayload());

    renderResourceDetail();

    await user.click(await findStickyButton('立即购买'));

    const sheet = await screen.findByRole('dialog', { name: '确认订单' });
    expect(within(sheet).getAllByText('演示资源').length).toBeGreaterThan(0);
    expect(within(sheet).getByText('原价')).toBeInTheDocument();
    expect(within(sheet).getByText('最低会员价')).toBeInTheDocument();
    expect(within(sheet).getByText('79', { selector: '.price__value' })).toBeInTheDocument();
    expect(within(sheet).getAllByText('99', { selector: '.price__value' }).length).toBeGreaterThan(0);
    expect(within(sheet).getByRole('button', { name: '提交订单' })).toBeEnabled();
    expect(within(sheet).getByText('提交后生成订单，支付成功后在当前页展示交付凭证。')).toBeInTheDocument();
  });

  it('opens delivery after submitting order and confirming payment', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail.mockResolvedValueOnce(createResourcePayload({ id: 42, slug: 'demo-resource' }));
    mockedCreateResourceOrder.mockResolvedValueOnce({ orderNo: 'ORD-001', amount: 99, status: 'pending' });
    mockedPayResourceOrder.mockResolvedValueOnce({ paid: true, orderNo: 'ORD-001' });
    mockedOpenResourceDelivery.mockResolvedValueOnce({
      panUrl: 'https://pan.example.com/s/demo-resource',
      extractionCode: 'ABCD',
      firstOpenFree: true,
    });

    renderResourceDetail();

    await user.click(await findStickyButton('立即购买'));
    await user.click(await screen.findByRole('button', { name: '提交订单' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    const deliveryPanel = await screen.findByRole('dialog', { name: '交付凭证' });
    expect(within(deliveryPanel).getByRole('link', { name: 'https://pan.example.com/s/demo-resource' })).toHaveAttribute(
      'href',
      'https://pan.example.com/s/demo-resource',
    );
    expect(within(deliveryPanel).getByText('ABCD')).toBeInTheDocument();
    expect(within(deliveryPanel).getByText('交付凭证使用提醒')).toBeInTheDocument();
    expect(within(deliveryPanel).getByText(/请先转存到自己的网盘/)).toBeInTheDocument();
    expect(within(deliveryPanel).getByText('资源使用提醒')).toBeInTheDocument();
    expect(within(deliveryPanel).getByText(/24 小时内删除/)).toBeInTheDocument();
    expect(within(deliveryPanel).getByText(/本次为首次交付，不扣查看次数/)).toBeInTheDocument();
    expect(mockedCreateResourceOrder).toHaveBeenCalledWith(expect.objectContaining({ resourceId: 42, slug: 'demo-resource', clientRequestId: expect.any(String) }));
    expect(mockedPayResourceOrder).toHaveBeenCalledWith('ORD-001');
    expect(mockedOpenResourceDelivery).toHaveBeenCalledWith('demo-resource');
  });

  it('opens purchased delivery from API when delivery metadata is available and shows returned credentials', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({
        purchased: true,
        delivery: { status: 'available', remainingOpenCount: 5, canOpen: true, firstOpenFree: true, expiresAt: '2026-11-30T00:00:00Z' },
        slug: 'demo-resource',
      }),
    );
    mockedOpenResourceDelivery.mockResolvedValueOnce({
      panUrl: 'https://pan.example.com/s/purchased-resource',
      extractionCode: 'PAID',
      firstOpenFree: false,
    });

    renderResourceDetail();

    await user.click(await findStickyButton('查看交付'));

    const deliveryPanel = await screen.findByRole('dialog', { name: '交付凭证' });
    expect(within(deliveryPanel).getByRole('link', { name: 'https://pan.example.com/s/purchased-resource' })).toHaveAttribute(
      'href',
      'https://pan.example.com/s/purchased-resource',
    );
    expect(within(deliveryPanel).getByText('PAID')).toBeInTheDocument();
    expect(mockedOpenResourceDelivery).toHaveBeenCalledTimes(1);
    expect(mockedOpenResourceDelivery).toHaveBeenCalledWith('demo-resource');
    expect(screen.queryByText('暂无链接')).not.toBeInTheDocument();
  });

  it('offers and completes one free self-service reissue when delivery is exhausted', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail
      .mockResolvedValueOnce(
        createResourcePayload({
          purchased: true,
          delivery: {
            status: 'exhausted',
            remainingOpenCount: 0,
            canOpen: false,
            canSelfReissue: true,
            reissueCount: 0,
            expiresAt: '2026-11-30T00:00:00Z',
          },
        }),
      )
      .mockResolvedValueOnce(
        createResourcePayload({
          purchased: true,
          delivery: {
            status: 'available',
            remainingOpenCount: 5,
            canOpen: true,
            firstOpenFree: true,
            canSelfReissue: false,
            reissueCount: 1,
            expiresAt: '2026-12-30T00:00:00Z',
          },
        }),
      );
    mockedRequestResourceDeliveryReissue.mockResolvedValueOnce({
      mode: 'reissued',
      message: '已为你免费补发一次查看次数',
      remainingOpenCount: 5,
    });

    renderResourceDetail();

    await user.click(await findStickyButton('申请补发'));

    expect(mockedRequestResourceDeliveryReissue).toHaveBeenCalledWith('demo-resource');
    expect(await screen.findByText('已为你免费补发一次查看次数')).toBeInTheDocument();
    expect(await findStickyButton('查看交付')).toBeInTheDocument();
    expect(mockedFetchResourceDetail).toHaveBeenCalledTimes(2);
  });

  it('submits a support ticket when self-service reissue is no longer available', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({
        purchased: true,
        delivery: {
          status: 'expired',
          remainingOpenCount: 0,
          canOpen: false,
          canSelfReissue: false,
          reissueCount: 1,
          expiresAt: '2026-10-01T00:00:00Z',
        },
      }),
    );
    mockedRequestResourceDeliveryReissue.mockResolvedValueOnce({
      mode: 'ticket',
      message: '补发申请已提交，客服会尽快处理',
      ticketId: 88,
    });

    renderResourceDetail();

    await user.click(await findStickyButton('联系客服补发'));

    expect(mockedRequestResourceDeliveryReissue).toHaveBeenCalledWith('demo-resource');
    expect(await screen.findByText('补发申请已提交，客服会尽快处理')).toBeInTheDocument();
    expect(mockedFetchResourceDetail).toHaveBeenCalledTimes(1);
  });

  it('shows a five-minute grace window without consuming a view', async () => {
    const user = userEvent.setup();
    const graceUntil = new Date(Date.now() + 4 * 60 * 1000).toISOString();
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({
        purchased: true,
        delivery: {
          status: 'available',
          remainingOpenCount: 0,
          canOpen: true,
          graceActive: true,
          graceUntil,
          freeWithinMinutes: 5,
          expiresAt: '2026-11-30T00:00:00Z',
        },
      }),
    );
    mockedOpenResourceDelivery.mockResolvedValueOnce({
      panUrl: 'https://pan.example.com/s/grace-resource',
      extractionCode: 'GRACE',
      remainingOpenCount: 0,
      firstOpenFree: false,
      graceFree: true,
      graceUntil,
      freeWithinMinutes: 5,
    });

    renderResourceDetail();

    expect(await screen.findByText('免扣期内')).toBeInTheDocument();
    expect(screen.getByText('5 分钟内重新查看不扣次数')).toBeInTheDocument();
    await user.click(await findStickyButton('查看交付'));

    const deliveryPanel = await screen.findByRole('dialog', { name: '交付凭证' });
    expect(within(deliveryPanel).getByText(/本次在 5 分钟免扣期内，不扣查看次数/)).toBeInTheDocument();
    expect(within(deliveryPanel).getByText('0')).toBeInTheDocument();
    expect(mockedOpenResourceDelivery).toHaveBeenCalledWith('demo-resource');
  });

  it('shows a delivery error instead of success when purchased delivery API fails', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({
        purchased: true,
        delivery: { status: 'available', remainingOpenCount: 5, canOpen: true, firstOpenFree: true, expiresAt: '2026-11-30T00:00:00Z' },
      }),
    );
    mockedOpenResourceDelivery.mockRejectedValueOnce(new Error('delivery failed'));

    renderResourceDetail();

    await user.click(await findStickyButton('查看交付'));

    expect(await screen.findByRole('alert')).toHaveTextContent('交付打开失败，请稍后重试');
    expect(screen.queryByRole('dialog', { name: '交付凭证' })).not.toBeInTheDocument();
    expect(screen.queryByText('交付凭证已生成')).not.toBeInTheDocument();
  });

  it('stops payment flow when pay result is failed and does not open delivery', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail.mockResolvedValueOnce(createResourcePayload({ id: 42, slug: 'demo-resource' }));
    mockedCreateResourceOrder.mockResolvedValueOnce({ orderNo: 'ORD-FAILED', amount: 99, status: 'pending' });
    mockedPayResourceOrder.mockResolvedValueOnce({ paid: false, orderNo: 'ORD-FAILED', status: 'failed' });

    renderResourceDetail();

    await user.click(await findStickyButton('立即购买'));
    await user.click(await screen.findByRole('button', { name: '提交订单' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('支付失败，请确认后重试');
    expect(mockedOpenResourceDelivery).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: '交付凭证' })).not.toBeInTheDocument();
  });

  it('clears order errors when reopening the purchase sheet', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail.mockResolvedValueOnce(createResourcePayload());
    mockedCreateResourceOrder.mockRejectedValueOnce(new Error('order failed'));

    renderResourceDetail();

    await user.click(await findStickyButton('立即购买'));
    await user.click(await screen.findByRole('button', { name: '提交订单' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('下单失败，请稍后重试');

    await user.click(screen.getByLabelText('关闭弹层'));
    await user.click(within(screen.getByRole('region', { name: '资源购买操作' })).getByRole('button', { name: '立即购买' }));

    expect(await screen.findByRole('dialog', { name: '确认订单' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows zero amount for VIP unlock payment', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({ unlockedByVip: true, unlocked: false, purchased: false, price: 99, currentPrice: 99 }),
    );
    mockedCreateResourceOrder.mockResolvedValueOnce({ orderNo: 'ORD-VIP', amount: 0, status: 'pending' });

    renderResourceDetail();

    await user.click(await findStickyButton('会员免费领取'));
    await user.click(await screen.findByRole('button', { name: '确认免费获取' }));

    const paymentSheet = await screen.findByRole('dialog', { name: '支付确认' });
    expect(within(paymentSheet).getByText('0', { selector: '.price__value' })).toBeInTheDocument();
    expect(within(paymentSheet).getByText('免费')).toBeInTheDocument();
    expect(within(paymentSheet).getByText('99', { selector: '.price__value' })).toBeInTheDocument();
  });

  it('shows tomorrow when the daily vip claim quota is exhausted', async () => {
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({
        unlockedByVip: true,
        unlocked: false,
        purchased: false,
        vipFree: true,
        vipClaimQuota: {
          dailyLimit: 2,
          monthlyLimit: 8,
          dailyUsed: 2,
          monthlyUsed: 3,
          dailyRemaining: 0,
          monthlyRemaining: 5,
          dailyResetAt: '2026-11-13T00:00:00Z',
          monthlyResetAt: '2026-12-01T00:00:00Z',
        },
      }),
    );

    renderResourceDetail();

    const button = await findStickyButton('明日可领');
    expect(button).toBeDisabled();
  });

  it('guards repeated order submit clicks while loading', async () => {
    const user = userEvent.setup();
    let resolveOrder: (value: { orderNo: string; amount: number; status: string }) => void = () => undefined;
    mockedFetchResourceDetail.mockResolvedValueOnce(createResourcePayload());
    mockedCreateResourceOrder.mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveOrder = resolve;
      }),
    );

    renderResourceDetail();

    await user.click(await findStickyButton('立即购买'));
    const submitButton = await screen.findByRole('button', { name: '提交订单' });
    await user.dblClick(submitButton);

    expect(mockedCreateResourceOrder).toHaveBeenCalledTimes(1);
    resolveOrder({ orderNo: 'ORD-001', amount: 99, status: 'pending' });
    expect(await screen.findByRole('dialog', { name: '支付确认' })).toBeInTheDocument();
  });

  it('navigates anonymous users to login with redirect when CTA is clicked', async () => {
    const user = userEvent.setup();
    window.localStorage.clear();
    mockedFetchResourceDetail.mockResolvedValueOnce(createResourcePayload());

    renderResourceDetail('/resources/demo-resource?from=qa');

    await user.click(await findStickyButton('登录后购买'));

    expect(await screen.findByText('登录页 redirect=/resources/demo-resource?from=qa')).toBeInTheDocument();
  });

  it('clears stale resource detail and closes purchase sheet when slug changes', async () => {
    const user = userEvent.setup();
    mockedFetchResourceDetail
      .mockResolvedValueOnce(createResourcePayload({ slug: 'old-resource', title: '旧资源标题' }))
      .mockImplementationOnce(() => new Promise(() => undefined));

    renderSwitchableResourceDetail();

    expect(await screen.findByRole('heading', { name: '旧资源标题' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('region', { name: '资源购买操作' })).getByRole('button', { name: '立即购买' }));
    expect(await screen.findByRole('dialog', { name: '确认订单' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '切换资源' }));

    expect(screen.getByText('资源加载中...')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '旧资源标题' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: '确认订单' })).not.toBeInTheDocument();
    expect(mockedFetchResourceDetail).toHaveBeenLastCalledWith('new-resource');
  });

  it('does not treat vipIncluded as VIP-unlock eligibility without explicit user membership state', async () => {
    mockedFetchResourceDetail.mockResolvedValueOnce(
      createResourcePayload({ vipIncluded: true, unlockedByVip: false, unlocked: false }),
    );

    renderResourceDetail();

    expect(await findStickyButton('立即购买')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '资源购买操作' })).queryByRole('button', { name: '会员免费领取' })).not.toBeInTheDocument();
  });

  it('shows favorite, comment, and question engagement entry points on the detail page', async () => {
    window.localStorage.clear();
    mockedFetchResourceDetail.mockResolvedValueOnce(createResourcePayload({ id: 42 }));

    renderResourceDetail();

    expect(await screen.findByRole('heading', { name: '演示资源' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '资源互动' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '收藏' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '发表评论' })).toBeInTheDocument();
    expect(screen.getByText('登录后即可发表评论，分享你的使用体验或建议。')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '用户评论' })).toBeInTheDocument();
  });
});
