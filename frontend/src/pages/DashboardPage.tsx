import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { RequireAuth } from '../features/auth/RequireAuth';
import { fetchAccountSummary, type AccountSummary } from '../entities/account/api';
import { checkInAccount } from '../entities/growth/api';
import { GrowthCard } from '../features/growth/GrowthCard';
import { AvatarStudio } from '../features/growth/AvatarStudio';
import { LeaderboardModal } from '../features/growth/LeaderboardModal';
import { cancelUserOrder, fetchUserOrders } from '../entities/order/api';
import { fetchTickets, type Ticket } from '../entities/support/api';
import type { UserOrder } from '../entities/order/types';
import { TicketSheet } from '../features/ticket/TicketSheet';
import { payResourceOrder } from '../features/purchase/orderApi';
import { payMembershipOrder } from '../entities/membership/api';
import { createApiError } from '../shared/api/http';
import { formatStarAmount, formatStarBalance } from '../shared/format/stars';
import { StatusTag } from '../shared/ui/StatusTag';
import { formatDateTime } from '../shared/format/date';
import { PageState } from '../shared/ui/PageState';
import { UserAvatar } from '../shared/ui/UserAvatar';
import { VipBadge } from '../shared/ui/VipBadge';
import { saveStoredUserAvatar, getStoredUserAvatar } from '../shared/user/avatarStorage';
import { clearUserSession, getUserSession, saveUserSession } from '../features/auth/authStore';
import { OrdersPanel } from './dashboard/OrdersPanel';
import { PaymentSheet } from '../widgets/PaymentSheet';
import { CouponWallet } from '../features/coupons/CouponWallet';
import { useDashboardPageConfig } from '../entities/pageConfig/pageConfigHooks';
import './DashboardPage.css';
import '../shared/styles/market-pages.css';

type DashboardTab = 'membership' | 'orders' | 'tickets' | 'coupons';

function normalizeTab(value: string | null): DashboardTab {
  if (value === 'refunds') {
    return 'orders';
  }
  if (value === 'orders' || value === 'membership' || value === 'tickets' || value === 'coupons') {
    return value;
  }
  return 'membership';
}

function DashboardContent() {
  const config = useDashboardPageConfig();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const activeTab = normalizeTab(searchParams.get('tab'));
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [orders, setOrders] = useState<UserOrder[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tabError, setTabError] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [paymentOrder, setPaymentOrder] = useState<UserOrder | null>(null);
  const [paying, setPaying] = useState(false);
  const [checkInCoinAmount, setCheckInCoinAmount] = useState(0);
  const [studioOpen, setStudioOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInNotice, setCheckInNotice] = useState('');
  const [checkInError, setCheckInError] = useState('');
  const lastTabRef = useRef<DashboardTab>(activeTab);
  const tabRequestRef = useRef(0);

  // Dynamic tabs based on config
  const tabs: { key: DashboardTab; label: string }[] = [
    { key: 'membership', label: config.tabMembership },
    { key: 'orders', label: config.tabOrders },
    { key: 'tickets', label: config.tabTickets },
    { key: 'coupons', label: '券包' },
  ];

  useEffect(() => {
    let active = true;

    fetchAccountSummary()
      .then((data) => {
        if (active) {
          setSummary(data);
        }
      })
      .catch(() => {
        if (active) {
          setError(config.errorDescription);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [config.errorDescription]);

  async function loadOrders() {
    const data = await fetchUserOrders();
    setOrders(data);
  }

  async function refreshSummary() {
    try {
      const data = await fetchAccountSummary();
      setSummary(data);
    } catch {
      // The visible page keeps its last known state; studio actions already
      // report their own API errors.
    }
  }

  useEffect(() => {
    if (lastTabRef.current !== activeTab) {
      setTabError('');
      setPaymentError('');
      lastTabRef.current = activeTab;
    }

    const requestId = tabRequestRef.current + 1;
    tabRequestRef.current = requestId;
    const applyIfCurrent = <T,>(setter: (data: T) => void) => (data: T) => {
      if (tabRequestRef.current === requestId) {
        setter(data);
      }
    };
    const handleTabError = () => {
      if (tabRequestRef.current === requestId) {
        setTabError(config.tabError);
      }
    };

    const timer = window.setTimeout(() => {
      if (activeTab === 'orders') {
        void fetchUserOrders()
          .then(applyIfCurrent(setOrders))
          .catch(handleTabError);
      } else if (activeTab === 'tickets') {
        void fetchUserOrders()
          .then(applyIfCurrent(setOrders))
          .catch(handleTabError);
        void fetchTickets()
          .then(applyIfCurrent(setTickets))
          .catch(handleTabError);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [activeTab, config.tabError]);

  useEffect(() => {
    if (!summary) return;
    if (summary.profile.avatarUrl) {
      saveStoredUserAvatar({ userId: summary.profile.id, avatarUrl: summary.profile.avatarUrl });
    }
    const session = getUserSession();
    if (session && session.user.id === summary.profile.id) {
      const nextUser = {
        ...session.user,
        avatarUrl: summary.profile.avatarUrl || session.user.avatarUrl,
        level: summary.growth?.level ?? summary.profile.level,
        avatarFrameKey: summary.profile.avatarFrameKey,
        isVip: summary.profile.isVip,
      };
      if (
        session.user.avatarUrl !== nextUser.avatarUrl
        || session.user.level !== nextUser.level
        || session.user.avatarFrameKey !== nextUser.avatarFrameKey
        || session.user.isVip !== nextUser.isVip
      ) {
        saveUserSession({ ...session, user: nextUser });
      }
    }
  }, [
    summary,
  ]);

  function handlePay(orderNo: string) {
    const order = orders.find((o) => o.orderNo === orderNo);
    if (!order) return;
    setPaymentError('');
    setCheckInCoinAmount(0);
    setPaymentOrder(order);
  }

  async function handleConfirmPayment() {
    if (!paymentOrder || paying) return;
    setPaying(true);
    setPaymentError('');
    try {
      if (paymentOrder.type === 'Membership') {
        if (checkInCoinAmount > 0) await payMembershipOrder(paymentOrder.orderNo, checkInCoinAmount);
        else await payMembershipOrder(paymentOrder.orderNo);
      } else {
        if (checkInCoinAmount > 0) await payResourceOrder(paymentOrder.orderNo, checkInCoinAmount);
        else await payResourceOrder(paymentOrder.orderNo);
      }
      setPaymentOrder(null);
      await Promise.all([loadOrders(), refreshSummary()]);
    } catch (error: unknown) {
      setPaymentError(createApiError(error).message);
      await loadOrders();
    } finally {
      setPaying(false);
    }
  }

  async function handleCancel(orderNo: string) {
    setPaymentError('');
    try {
      await cancelUserOrder(orderNo);
      await loadOrders();
    } catch (error: unknown) {
      setPaymentError(createApiError(error).message);
    }
  }

  function handleSwitchAccount() {
    clearUserSession();
    navigate('/login?redirect=/dashboard', { replace: true });
  }

  function handleLogout() {
    clearUserSession();
    navigate('/', { replace: true });
  }

  async function handleCheckIn() {
    if (checkingIn || summary?.growth?.checkedInToday) return;
    setCheckingIn(true);
    setCheckInError('');
    setCheckInNotice('');
    try {
      const result = await checkInAccount();
      setSummary((current) => (current ? {
        ...current,
        growth: result.growth,
        wallet: {
          ...current.wallet,
          starBalance: result.walletBalance,
          checkInCoinBalance: result.checkInCoinBalance,
        },
      } : current));
      setCheckInNotice(result.alreadyCheckedIn
        ? '今天已经签到过了，明天再来。'
        : result.bonusStars > 0
          ? `签到成功：+${result.totalExperience} 经验，+${result.totalStars} 签到币（含连签奖励）`
          : `签到成功：+${result.totalExperience} 经验，+${result.totalStars} 签到币`);
    } catch (error: unknown) {
      setCheckInError(createApiError(error).message || '签到失败，请稍后重试');
    } finally {
      setCheckingIn(false);
    }
  }

  if (loading) {
    return <PageState variant="loading" title="个人中心加载中" description="正在同步你的订单、收藏和会员信息。" />;
  }

  if (error || !summary) {
    return <PageState variant="error" title="暂时无法打开个人中心" description={error || '请稍后重试'} />;
  }

  const membershipActive = Boolean(summary.membership?.active);
  const membershipIsLifetime = Boolean(summary.membership?.isLifetime);

  return (
    <section className="dashboard-page">
      {summary.banned ? (
        <div className="dashboard-page__ban" role="alert">
          <div>
            <strong>账号已被封禁</strong>
            <p>{summary.banReason || '因内容违规，账号当前仅可浏览。'} 违规次数：{summary.violationCount ?? 0} 次。</p>
            <p>封禁期间已购买资源不可访问，也不能继续购买。每个账号仅可提交一次解封申请。</p>
          </div>
          <Link to="/account/unban">{summary.canAppealUnban ? '申请解封' : summary.unbanAppealStatus === 'Pending' ? '解封审核中' : '查看解封申请'}</Link>
        </div>
      ) : null}
      <aside className="dashboard-page__side">
      <header className="dashboard-page__profile-card">
        <div className="dashboard-page__profile-row">
          <div className="dashboard-page__identity">
            <div className="dashboard-page__name-row">
              <strong>{summary.profile.name}</strong>
              <StatusTag variant="info">Lv.{summary.growth?.level ?? summary.profile.level ?? 1}</StatusTag>
            </div>
            {summary.profile.email ? <span>{summary.profile.email}</span> : null}
            <div className="dashboard-page__identity-tags">
              {summary.profile.isVip || membershipActive ? <VipBadge /> : null}
              <button
                type="button"
                className="dashboard-page__leaderboard-link"
                onClick={() => setLeaderboardOpen(true)}
              >
                排行榜
              </button>
            </div>
          </div>

          <div className="dashboard-page__avatar-block">
            <UserAvatar
              name={summary.profile.name}
              avatarUrl={summary.profile.avatarUrl || getStoredUserAvatar(summary.profile.id)}
              level={summary.growth?.level ?? summary.profile.level}
              frameKey={summary.profile.avatarFrameKey}
              isVip={Boolean(summary.profile.isVip || membershipActive)}
            />
            {summary.profile.avatarReviewStatus === 'PendingReview' ? (
              <span className="dashboard-page__avatar-review">头像审核中</span>
            ) : null}
          </div>
        </div>

        {summary.growth ? (
          <GrowthCard
            growth={summary.growth}
            isVip={Boolean(summary.profile.isVip || membershipActive)}
            checkingIn={checkingIn}
            notice={checkInNotice}
            error={checkInError}
            onCheckIn={() => void handleCheckIn()}
            onOpenStudio={() => setStudioOpen(true)}
          />
        ) : null}

        <div className="dashboard-page__balance-row">
          <div>
            <span>{config.starBalanceLabel}</span>
            <strong>{formatStarBalance(summary.wallet?.starBalance)}</strong>
            <small>签到币 {formatStarAmount(summary.wallet?.checkInCoinBalance)}（与星币同购买力，仅签到获得）</small>
            <small>购买资源或会员时可选择用签到币抵扣；1 CNY = 1 星币</small>
          </div>
          <Link className="dashboard-page__recharge" to="/recharge">
            {config.rechargeButtonText}
          </Link>
        </div>
        <div className="dashboard-page__account-actions">
          <Link className="dashboard-page__account-button" to="/account/change-password">
            修改密码
          </Link>
          <Link className="dashboard-page__account-button" to="/account/sessions">
            登录设备
          </Link>
          <button type="button" className="dashboard-page__account-button" onClick={handleSwitchAccount}>
            切换账号
          </button>
          <button type="button" className="dashboard-page__account-button dashboard-page__account-button--logout" onClick={handleLogout}>
            退出登录
          </button>
        </div>
        <Link className="dashboard-page__danger-link" to="/account/deactivate">注销账号</Link>
      </header>

      <div className="dashboard-page__stats" role="list" aria-label="账户概览">
        <Link role="listitem" to="/dashboard?tab=orders">
          <strong>{summary.stats.orders}</strong>
          <span>{config.statsOrders}</span>
        </Link>
        <Link role="listitem" to="/favorites">
          <strong>{summary.stats.favorites}</strong>
          <span>{config.statsFavorites}</span>
        </Link>
        <Link role="listitem" to="/dashboard?tab=tickets">
          <strong>{summary.stats.messages}</strong>
          <span>{config.statsMessages}</span>
        </Link>
      </div>
      </aside>

      <div className="dashboard-page__body">
        <div className="dashboard-page__tabs" role="tablist" aria-label="个人中心功能">
        {tabs.map((tab) => (
          <Link
            aria-selected={activeTab === tab.key}
            className={activeTab === tab.key ? 'dashboard-page__tab dashboard-page__tab--active' : 'dashboard-page__tab'}
            key={tab.key}
            role="tab"
            to={`/dashboard?tab=${tab.key}`}
          >
            {tab.label}
          </Link>
        ))}
        </div>

        <section className="dashboard-page__panel" role="tabpanel" aria-label={tabs.find((tab) => tab.key === activeTab)?.label}>
        {tabError ? <p className="dashboard-page__error" role="alert">{tabError}</p> : null}
        {paymentError ? <p className="dashboard-page__error" role="alert">{paymentError}</p> : null}
        {activeTab === 'membership' ? (
          <div className="dashboard-page__membership">
            <div className="dashboard-page__membership-head">
              <div>
                <p className="page-eyebrow">{config.membershipStatusTitle}</p>
                <h2>{membershipActive ? summary.membership?.planName || config.membershipActiveText : config.membershipInactiveText}</h2>
              </div>
              <Link className="dashboard-page__text-link" to="/vip">
                {membershipActive ? '查看会员权益' : '去开通'}
              </Link>
            </div>
            {membershipActive ? (
              <p>
                {membershipIsLifetime
                  ? '永久有效 · VIP 专区资源可 0 元领取'
                  : summary.membership?.expiresAt
                    ? `${config.membershipExpiresText} ${formatDateTime(summary.membership.expiresAt)}`
                    : '会员权益已生效'}
              </p>
            ) : (
              <p>{config.membershipNoMemberText}</p>
            )}
            <p className="dashboard-page__membership-hint">寄售商品不参与会员折扣；所有交付均从已支付订单进入。</p>
          </div>
        ) : null}
        {activeTab === 'orders' ? <OrdersPanel orders={orders} onPay={handlePay} onCancel={handleCancel} /> : null}
        {activeTab === 'tickets' ? <TicketSheet key={tickets.map((ticket) => ticket.id).join('-')} initialTickets={tickets} orders={orders} /> : null}
        {activeTab === 'coupons' ? <CouponWallet /> : null}
        </section>
      </div>
      <PaymentSheet
        open={Boolean(paymentOrder)}
        orderNo={paymentOrder?.orderNo}
        amountText={formatStarBalance(paymentOrder?.amount)}
        payableAmount={paymentOrder?.amount}
        checkInCoinBalance={summary.wallet?.checkInCoinBalance}
        checkInCoinAmount={checkInCoinAmount}
        onCheckInCoinAmountChange={setCheckInCoinAmount}
        loading={paying}
        errorMessage={paymentError}
        notice="支付成功后将自动完成订单交付。签到币与星币购买力相同。"
        onConfirm={() => void handleConfirmPayment()}
        onClose={() => { if (!paying) { setPaymentOrder(null); setPaymentError(''); } }}
      />
      <AvatarStudio
        open={studioOpen}
        name={summary.profile.name}
        onClose={() => setStudioOpen(false)}
        onChanged={refreshSummary}
      />
      <LeaderboardModal
        open={leaderboardOpen}
        currentUserId={summary.profile.id}
        onClose={() => setLeaderboardOpen(false)}
      />
    </section>
  );
}

export default function DashboardPage() {
  return (
    <RequireAuth>
      <DashboardContent />
    </RequireAuth>
  );
}
