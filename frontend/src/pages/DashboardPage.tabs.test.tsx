import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DashboardPage from './DashboardPage';
import { saveUserSession } from '../features/auth/authStore';
import { fetchAccountSummary, uploadAccountAvatar } from '../entities/account/api';
import { fetchUserNotices, fetchUserOrders, markNoticeRead } from '../entities/order/api';
import { fetchTickets } from '../entities/support/api';
import { payResourceOrder } from '../features/purchase/orderApi';
import { payMembershipOrder } from '../entities/membership/api';

vi.mock('../entities/account/api', () => ({
  fetchAccountSummary: vi.fn(),
  uploadAccountAvatar: vi.fn(),
}));

vi.mock('../entities/growth/api', () => ({
  fetchAvatarCatalog: vi.fn().mockResolvedValue({
    builtIns: [],
    frames: [],
    current: {
      avatarType: 'Initials',
      avatarKey: '',
      avatarUrl: '',
      avatarFrameKey: 'normal-mist',
      avatarFrameSelectedKey: '',
      defaultAvatarFrameKey: 'normal-mist',
      level: 10,
      experience: 887,
      isVip: false,
    },
  }),
  checkInAccount: vi.fn(),
  selectBuiltInAvatar: vi.fn(),
  selectAvatarFrame: vi.fn(),
  fetchLeaderboard: vi.fn().mockResolvedValue({
    myRank: 3,
    totalUsers: 10,
    items: [
      { rank: 1, id: 9, name: '榜首用户', level: 20, experience: 2000, avatarUrl: '', isVip: true, avatarFrameKey: 'vip-gold' },
      { rank: 2, id: 8, name: '第二名用户', level: 15, experience: 1500, avatarUrl: '', isVip: false, avatarFrameKey: 'normal-lime' },
      { rank: 3, id: 1, name: '源仓用户', level: 10, experience: 887, avatarUrl: '', isVip: false, avatarFrameKey: 'normal-mist' },
    ],
  }),
}));

vi.mock('../entities/order/api', () => ({
  fetchUserOrders: vi.fn(),
  fetchUserNotices: vi.fn(),
  markNoticeRead: vi.fn(),
}));

vi.mock('../features/purchase/orderApi', () => ({
  payResourceOrder: vi.fn(),
}));

vi.mock('../entities/membership/api', () => ({
  payMembershipOrder: vi.fn(),
}));

vi.mock('../entities/support/api', () => ({
  fetchTickets: vi.fn(),
  ticketStatusLabel: (status: string) => status,
  ticketPriorityLabel: (priority?: string) => priority ?? '',
  refundStatusLabel: (status: string) => status,
}));

const summary = {
  profile: { id: 1, name: '源仓用户', email: 'user@example.com', level: 10, avatarFrameKey: 'normal-mist', isVip: false },
  stats: { orders: 1, favorites: 1, messages: 1 },
  membership: { active: false },
  wallet: { starBalance: 5000 },
  growth: {
    level: 10,
    experience: 887,
    maxLevel: 100,
    currentLevelXp: 810,
    nextLevelXp: 950,
    xpIntoLevel: 77,
    nextLevelCost: 140,
    progressPercent: 55,
    streak: 2,
    checkedInToday: false,
    todayRewardStars: 0,
    todayBonusStars: 0,
    lastCheckInDate: null,
  },
};

const orders = [{ orderNo: 'DASH-001', title: 'Dashboard 待支付订单', amount: 88, status: 'PendingPayment' as const }];
const notices = [{ id: 3, title: 'Dashboard 未读消息', content: '请查看订单状态', read: false }];

function renderDashboard(path: string, overrideSummary = summary) {
  saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
  vi.mocked(fetchAccountSummary).mockResolvedValue(overrideSummary);
  vi.mocked(fetchUserOrders).mockResolvedValue(orders);
  vi.mocked(fetchUserNotices).mockResolvedValue(notices);
  vi.mocked(fetchTickets).mockResolvedValue([
    { id: 4, ticketNo: 'TK-DASH', subject: 'Dashboard 工单', status: 'Submitted', currentStage: '已提交', nextStep: '等待客服受理' },
  ]);
  vi.mocked(markNoticeRead).mockResolvedValue(undefined);
  vi.mocked(payResourceOrder).mockResolvedValue({ orderNo: 'DASH-001', status: 'Paid' });
  vi.mocked(payMembershipOrder).mockResolvedValue({ paid: true, orderNo: 'DASH-MEM-001', status: 'Paid' });
  vi.mocked(uploadAccountAvatar).mockResolvedValue({ avatarUrl: 'data:image/png;base64,avatar-1' });

  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard" element={<DashboardPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('DashboardPage tabs', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.mocked(fetchAccountSummary).mockReset();
    vi.mocked(fetchUserOrders).mockReset();
    vi.mocked(fetchUserNotices).mockReset();
    vi.mocked(fetchTickets).mockReset();
    vi.mocked(markNoticeRead).mockReset();
    vi.mocked(payResourceOrder).mockReset();
    vi.mocked(payMembershipOrder).mockReset();
    vi.mocked(uploadAccountAvatar).mockReset();
  });

  it('shows star balance and links to the recharge page in the hero section', async () => {
    renderDashboard('/dashboard');

    expect(await screen.findByText('5,000 星币')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '充值' })).toHaveAttribute('href', '/recharge');
  });

  it('shows a ban banner with the one-time unban appeal entry', async () => {
    renderDashboard('/dashboard', {
      ...summary,
      banned: true,
      banReason: '累计三次违规',
      violationCount: 3,
      canAppealUnban: true,
    });

    expect(await screen.findByText('账号已被封禁')).toBeInTheDocument();
    expect(screen.getByText(/累计三次违规/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '申请解封' })).toHaveAttribute('href', '/account/unban');
  });

  it('opens the avatar studio from the growth card without a quick upload link', async () => {
    const user = userEvent.setup();
    renderDashboard('/dashboard');

    expect(await screen.findByRole('img', { name: '源仓用户 的头像' })).toHaveTextContent('源仓');
    expect(screen.queryByLabelText('上传头像')).not.toBeInTheDocument();
    expect(screen.queryByText('更换头像')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '头像与装扮' }));
    expect(await screen.findByRole('dialog', { name: '头像与装扮' })).toBeInTheDocument();
  });

  it('keeps level beside the name while VIP and leaderboard stay in the tag row', async () => {
    renderDashboard('/dashboard', {
      ...summary,
      profile: { ...summary.profile, isVip: true },
      membership: { active: true, planName: '终身VIP', isLifetime: true },
    });

    const nameRow = (await screen.findByText('源仓用户')).closest('.dashboard-page__name-row');
    expect(nameRow).not.toBeNull();
    expect(nameRow).toHaveTextContent('Lv.10');
    expect(nameRow).not.toHaveTextContent('终身VIP');
    expect(nameRow).not.toHaveTextContent('永久');
    expect(nameRow).not.toHaveTextContent('到期');

    const tagRow = screen.getByLabelText('VIP 会员').closest('.dashboard-page__identity-tags');
    expect(tagRow).not.toBeNull();
    expect(tagRow).toContainElement(screen.getByRole('button', { name: '排行榜' }));
    expect(nameRow).not.toContainElement(screen.getByLabelText('VIP 会员'));
  });

  it('opens the level leaderboard from the membership card and shows my rank', async () => {
    const user = userEvent.setup();
    renderDashboard('/dashboard');

    const leaderboardButton = await screen.findByRole('button', { name: '排行榜' });
    expect(leaderboardButton.closest('.dashboard-page__identity-tags')).not.toBeNull();
    await user.click(leaderboardButton);
    expect(await screen.findByRole('dialog', { name: '等级排行榜' })).toBeInTheDocument();
    expect(await screen.findByText('第 3 名')).toBeInTheDocument();
    expect(screen.getByText('榜首用户')).toBeInTheDocument();
    expect(screen.getByText('Lv.20 · 2000 经验')).toBeInTheDocument();
    expect(screen.getByLabelText('VIP 会员')).toBeInTheDocument();
  });

  it('opens tickets tab from URL query and fetches support tickets without exposing admin entry', async () => {
    renderDashboard('/dashboard?tab=tickets');

    expect(await screen.findByRole('tab', { name: '工单' })).toHaveAttribute('aria-selected', 'true');
    expect(fetchTickets).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Dashboard 工单')).toBeInTheDocument();
    const panel = screen.getByRole('tabpanel', { name: '工单' });
    expect(panel).toHaveTextContent('Dashboard 工单');
    expect(panel).toHaveTextContent('当前阶段：已提交');
    expect(panel).toHaveTextContent('下一步：等待客服受理');
    expect(screen.queryByText('后台入口')).not.toBeInTheDocument();
  });

  it('redirects the legacy refunds tab to orders because refunds now live in order detail', async () => {
    renderDashboard('/dashboard?tab=refunds');

    expect(await screen.findByRole('tab', { name: '订单' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: '退款' })).not.toBeInTheDocument();
    expect(await screen.findByText('Dashboard 待支付订单')).toBeInTheDocument();
  });

  it('opens orders tab from URL query, fetches account orders, and never exposes admin entry', async () => {
    renderDashboard('/dashboard?tab=orders');

    expect(await screen.findByRole('tab', { name: '订单' })).toHaveAttribute('aria-selected', 'true');
    expect(fetchUserOrders).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Dashboard 待支付订单')).toBeInTheDocument();
    expect(screen.queryByText('后台入口')).not.toBeInTheDocument();
  });

  it('keeps the legacy favorites tab out of the dashboard', async () => {
    renderDashboard('/dashboard?tab=favorites');

    expect(await screen.findByRole('tab', { name: '会员' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: '收藏' })).not.toBeInTheDocument();
  });

  it('shows payment errors and prevents duplicate in-flight clicks', async () => {
    const user = userEvent.setup();
    let rejectPayment: (error: Error) => void = () => undefined;
    vi.mocked(payResourceOrder).mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectPayment = reject;
      }),
    );
    renderDashboard('/dashboard?tab=orders');

    const payButton = await screen.findByRole('button', { name: '补支付' });
    await user.click(payButton);
    const confirmButton = await screen.findByRole('button', { name: '确认支付' });
    await user.click(confirmButton);
    await user.click(confirmButton);
    rejectPayment(new Error('pay failed'));

    expect(payResourceOrder).toHaveBeenCalledTimes(1);
    expect((await screen.findAllByText('请求失败，请稍后重试')).length).toBeGreaterThan(0);
  });

  it('refreshes orders after successful payment', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchUserOrders)
      .mockResolvedValueOnce(orders)
      .mockResolvedValueOnce([{ ...orders[0], status: 'Paid' as const }]);
    renderDashboard('/dashboard?tab=orders');

    await user.click(await screen.findByRole('button', { name: '补支付' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    await waitFor(() => expect(fetchUserOrders).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('已支付')).toBeInTheDocument();
  });

  it('ignores stale tab fetch responses after navigating to another tab', async () => {
    const user = userEvent.setup();
    let resolveTickets: (value: Awaited<ReturnType<typeof fetchTickets>>) => void = () => undefined;
    vi.mocked(fetchTickets).mockReturnValueOnce(new Promise((resolve) => { resolveTickets = resolve; }));
    renderDashboard('/dashboard?tab=tickets');

    await user.click(await screen.findByRole('tab', { name: '订单' }));
    expect(await screen.findByRole('tab', { name: '订单' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Dashboard 待支付订单')).toBeInTheDocument();

    resolveTickets([{ id: 8, ticketNo: 'TK-STALE', subject: '过期工单响应', status: 'Submitted', currentStage: '已提交', nextStep: '等待客服受理' }]);

    await waitFor(() => expect(fetchTickets).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('tabpanel', { name: '订单' })).toHaveTextContent('Dashboard 待支付订单');
    await user.click(screen.getByRole('tab', { name: '工单' }));
    await waitFor(() => expect(fetchTickets).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('过期工单响应')).not.toBeInTheDocument();
  });

  it('routes membership pending order repayment to payMembershipOrder instead of payResourceOrder', async () => {
    const user = userEvent.setup();
    const membershipOrders = [
      { orderNo: 'DASH-MEM-001', title: '月度会员订单', amount: 39, status: 'PendingPayment' as const, type: 'Membership' },
    ];
    vi.mocked(fetchUserOrders).mockResolvedValue(membershipOrders);
    vi.mocked(payMembershipOrder).mockResolvedValue({ paid: true, orderNo: 'DASH-MEM-001', status: 'Paid' });

    // Render inline to keep our mock values (renderDashboard would override fetchUserOrders)
    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
    vi.mocked(fetchAccountSummary).mockResolvedValue(summary);
      vi.mocked(fetchUserNotices).mockResolvedValue(notices);
    vi.mocked(fetchTickets).mockResolvedValue([]);
    vi.mocked(markNoticeRead).mockResolvedValue(undefined);
    vi.mocked(uploadAccountAvatar).mockResolvedValue({ avatarUrl: 'data:image/png;base64,avatar-1' });

    render(
      <MemoryRouter initialEntries={['/dashboard?tab=orders']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: '补支付' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(payMembershipOrder).toHaveBeenCalledWith('DASH-MEM-001');
    expect(payResourceOrder).not.toHaveBeenCalled();
  });

  it('routes resource pending order repayment to payResourceOrder', async () => {
    const user = userEvent.setup();
    const resourceOrders = [
      { orderNo: 'DASH-RES-001', title: '资源订单', amount: 88, status: 'PendingPayment' as const, type: 'Resource' },
    ];
    vi.mocked(fetchUserOrders).mockResolvedValue(resourceOrders);
    vi.mocked(payResourceOrder).mockResolvedValue({ orderNo: 'DASH-RES-001', status: 'Paid' });

    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
    vi.mocked(fetchAccountSummary).mockResolvedValue(summary);
      vi.mocked(fetchUserNotices).mockResolvedValue(notices);
    vi.mocked(fetchTickets).mockResolvedValue([]);
    vi.mocked(markNoticeRead).mockResolvedValue(undefined);
    vi.mocked(uploadAccountAvatar).mockResolvedValue({ avatarUrl: 'data:image/png;base64,avatar-1' });

    render(
      <MemoryRouter initialEntries={['/dashboard?tab=orders']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: '补支付' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect(payResourceOrder).toHaveBeenCalledWith('DASH-RES-001');
    expect(payMembershipOrder).not.toHaveBeenCalled();
  });

  it('displays backend error message when dashboard repayment fails', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchUserOrders).mockResolvedValue([
      { orderNo: 'DASH-ERR-001', title: '失败订单', amount: 88, status: 'PendingPayment' as const, type: 'Resource' },
    ]);
    vi.mocked(payResourceOrder).mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { message: '星星余额不足，无法完成补支付' } },
    });

    saveUserSession({ token: 'abc', user: { id: 1, role: 'User', name: '用户' } });
    vi.mocked(fetchAccountSummary).mockResolvedValue(summary);
      vi.mocked(fetchUserNotices).mockResolvedValue(notices);
    vi.mocked(fetchTickets).mockResolvedValue([]);
    vi.mocked(markNoticeRead).mockResolvedValue(undefined);
    vi.mocked(uploadAccountAvatar).mockResolvedValue({ avatarUrl: 'data:image/png;base64,avatar-1' });

    render(
      <MemoryRouter initialEntries={['/dashboard?tab=orders']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: '补支付' }));
    await user.click(await screen.findByRole('button', { name: '确认支付' }));

    expect((await screen.findAllByText('星星余额不足，无法完成补支付')).length).toBeGreaterThan(0);
  });

  it('drops the redundant profile heading and puts the avatar after the identity block', async () => {
    renderDashboard('/dashboard');

    expect(await screen.findByText('源仓用户')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '个人中心' })).not.toBeInTheDocument();
    expect(screen.queryByText('用户中心')).not.toBeInTheDocument();

    const identity = document.querySelector('.dashboard-page__identity');
    const avatar = document.querySelector('.dashboard-page__avatar-block');
    expect(identity).not.toBeNull();
    expect(avatar).not.toBeNull();
    expect(identity!.compareDocumentPosition(avatar!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
