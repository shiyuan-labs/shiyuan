import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { fetchAccountSummary, type AccountSummary } from '../entities/account/api';
import { createGroupBuyTeam, fetchGroupBuyDetail, joinGroupBuyTeam } from '../entities/groupBuy/api';
import type { GroupBuyDetail, GroupBuyJoinResult, GroupBuyTeam } from '../entities/groupBuy/types';
import { hasUserSession } from '../features/auth/authStore';
import { useViewerIsVip } from '../features/auth/useViewerIsVip';
import { MemberPriceTierTooltip } from '../features/membership/MemberPriceTierTooltip';
import { coverFallback } from '../shared/ui/ResourceCover';
import { Button } from '../shared/ui/Button';
import { BottomSheet } from '../shared/ui/BottomSheet';
import { PageState } from '../shared/ui/PageState';
import { formatDateTime } from '../shared/format/date';
import { formatPriceAsStars, formatStarBalance } from '../shared/format/stars';
import './GroupBuyPage.css';

type PendingAction = { mode: 'create' } | { mode: 'join'; team: GroupBuyTeam };

function categoryName(resource: GroupBuyDetail['resource']) {
  if (!resource.category) return '货源';
  return typeof resource.category === 'string' ? resource.category : resource.category.name;
}

export default function GroupBuyPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isVip = useViewerIsVip();
  const [detail, setDetail] = useState<GroupBuyDetail | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [action, setAction] = useState<PendingAction | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [result, setResult] = useState<GroupBuyJoinResult | null>(null);
  const [selectedResourceId, setSelectedResourceId] = useState<number | undefined>(undefined);
  const loggedIn = hasUserSession();

  function loadDetail(resourceId = selectedResourceId) {
    setLoading(true);
    fetchGroupBuyDetail(slug, resourceId)
      .then((payload) => {
        setDetail(payload);
        setSelectedResourceId(payload.resource.id);
        setError('');
      })
      .catch(() => setError('拼团活动加载失败或已结束'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    setSelectedResourceId(undefined);
    setDetail(null);
    setLoading(true);
    fetchGroupBuyDetail(slug)
      .then((payload) => {
        setDetail(payload);
        setSelectedResourceId(payload.resource.id);
        setError('');
      })
      .catch(() => setError('拼团活动加载失败或已结束'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  useEffect(() => {
    if (!loggedIn) return;
    fetchAccountSummary().then(setAccount).catch(() => {});
  }, [loggedIn]);

  const balance = account?.wallet?.starBalance;
  const campaign = detail?.campaign;
  const resource = detail?.resource;
  const cover = useMemo(() => {
    if (!resource) return '';
    return resource.coverUrl || resource.coverImage || coverFallback(categoryName(resource));
  }, [resource]);

  function requireLogin() {
    if (loggedIn) return true;
    navigate(`/login?redirect=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
    return false;
  }

  function openCreate() {
    if (!requireLogin() || owned) return;
    setActionError('');
    setAction({ mode: 'create' });
  }

  function openJoin(team: GroupBuyTeam) {
    if (!requireLogin() || owned) return;
    setActionError('');
    setAction({ mode: 'join', team });
  }

  async function confirmAction() {
    if (!action || !campaign) return;
    setSubmitting(true);
    setActionError('');
    try {
      const payload = action.mode === 'create'
        ? await createGroupBuyTeam(campaign.slug, selectedResourceId)
        : await joinGroupBuyTeam(campaign.slug, action.team.id);
      setResult(payload);
      setAction(null);
      loadDetail();
      fetchAccountSummary().then(setAccount).catch(() => {});
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '拼团操作失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <main className="group-buy-page"><PageState variant="loading" title="正在加载拼团活动" /></main>;
  if (error || !detail || !campaign || !resource) {
    return (
      <main className="group-buy-page">
        <PageState variant="error" title={error || '拼团活动不存在'} action={<Button onClick={() => navigate('/')}>返回首页</Button>} />
      </main>
    );
  }

  const joined = Boolean(detail.joinedTeamId);
  const owned = Boolean(detail.ownedResource);
  const groupPrice = campaign.groupPrice ?? 0;

  return (
    <main className="group-buy-page">
      <section className="group-buy-hero">
        <p className="group-buy-eyebrow">{campaign.badge || '拼团活动'}</p>
        <h1>{campaign.title}</h1>
        <p className="group-buy-summary">{campaign.summary}</p>
        <div className="group-buy-meta">
          <span>{campaign.groupSize} 人成团</span>
          <span>{campaign.groupExpireHours} 小时内有效</span>
          {campaign.endsAt ? <span>活动截止 {formatDateTime(campaign.endsAt)}</span> : null}
        </div>
      </section>

      {(detail.resources?.length ?? 0) > 1 ? (
        <section className="group-buy-resource-switcher" aria-label="选择拼团资源">
          <span>本活动可选资源</span>
          <div>
            {(detail.resources ?? []).map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === resource.id ? 'is-active' : ''}
                onClick={() => { setSelectedResourceId(item.id); loadDetail(item.id); }}
              >
                {item.title}
                <small>{formatPriceAsStars(item.price)}</small>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {owned && !joined ? (
        <section className="group-buy-owned" role="status">
          <strong>你已拥有该资源</strong>
          <p>无需参与拼团。可直接前往「已购」查看资源交付，或打开资源详情。</p>
          <Link to="/library">查看已购资源</Link>
          <Link to={`/resources/${encodeURIComponent(resource.slug)}`}>查看资源详情</Link>
        </section>
      ) : null}

      <section className="group-buy-resource" aria-label="拼团资源">
        <img className="group-buy-resource__cover" src={cover} alt="" />
        <div className="group-buy-resource__copy">
          <span className="group-buy-resource__eyebrow">拼团资源</span>
          <Link to={`/resources/${encodeURIComponent(resource.slug)}`} className="group-buy-resource__title">{resource.title}</Link>
          <p>{resource.summary || '拼团成功后即可获得该资源交付。'}</p>
          <div className="group-buy-resource__prices">
            <span>原价 {formatPriceAsStars(resource.price)}</span>
            {!resource.consignment && typeof resource.memberPrice === 'number' && resource.memberPrice > 0 && resource.memberPrice < resource.price ? (
              <span>
                {isVip ? '会员价' : '最低会员价'} {formatPriceAsStars(isVip ? (resource.currentPrice ?? resource.memberPrice) : resource.memberPrice)}
                <MemberPriceTierTooltip
                  listPrice={resource.price}
                  memberPrice={resource.memberPrice}
                  vipIncluded={resource.vipIncluded}
                  isMember={isVip}
                />
              </span>
            ) : null}
            <strong>拼团价 {formatPriceAsStars(groupPrice)}</strong>
          </div>
          {campaign.activityNote ? <small>{campaign.activityNote}</small> : null}
        </div>
      </section>

      <section className="group-buy-action-card">
        <div>
          <span>拼团价</span>
          <strong>{formatPriceAsStars(groupPrice)}</strong>
          <p>{campaign.groupSize} 人成团，人数不足自动退款</p>
        </div>
        {joined ? (
          detail.joinedTeamStatus === 'Success' ? (
            <span className="group-buy-action-card__joined">已成团，资源已发放，可在「已购」查看</span>
          ) : (
            <span className="group-buy-action-card__joined">你已参团，等待成团</span>
          )
        ) : owned ? (
          <span className="group-buy-action-card__joined">你已拥有该资源，无需拼团</span>
        ) : (
          <Button type="button" onClick={openCreate} disabled={loading}>发起拼团</Button>
        )}
      </section>

      {result ? (
        <section className={`group-buy-result${result.completed ? ' group-buy-result--success' : ''}`} role="status">
          <strong>{result.completed ? '拼团成功' : '参团成功'}</strong>
          <p>{result.completed ? '资源已发放，可在「已购」中查看交付。' : `还差 ${result.remaining} 人成团，邀请朋友一起参团。`}</p>
          {result.completed ? <Link to="/library">查看已购资源</Link> : null}
        </section>
      ) : null}

      <section className="group-buy-teams" aria-labelledby="group-buy-teams-title">
        <div className="group-buy-section-head">
          <h2 id="group-buy-teams-title">正在拼团</h2>
          <span>{detail.teams.length} 个团</span>
        </div>
        {detail.teams.length === 0 ? (
          <p className="group-buy-empty">还没有人开团，发起第一个拼团吧。</p>
        ) : (
          <ul className="group-buy-team-list">
            {detail.teams.map((team) => {
              const percent = Math.min(100, Math.round((team.joinedCount / team.requiredSize) * 100));
              return (
                <li key={team.id} className="group-buy-team">
                  <div className="group-buy-team__head">
                    <div><strong>{team.leaderName}</strong> 的团</div>
                    <span>还差 {team.remaining} 人</span>
                  </div>
                  <div className="group-buy-team__progress" aria-label={`已参团 ${team.joinedCount}/${team.requiredSize}`}>
                    <span style={{ width: `${percent}%` }} />
                  </div>
                  <div className="group-buy-team__foot">
                    <span>{team.joinedCount}/{team.requiredSize} 人 · {formatDateTime(team.expiresAt)} 截止</span>
                    <Button type="button" variant="secondary" onClick={() => openJoin(team)} disabled={joined || owned}>{owned ? '已拥有' : '参团'}</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <BottomSheet open={Boolean(action)} onClose={() => { if (!submitting) { setAction(null); setActionError(''); } }} title={action?.mode === 'create' ? '发起拼团' : '参团确认'}>
        <div className="group-buy-confirm">
          <p>拼团价 <strong>{formatPriceAsStars(groupPrice)}</strong></p>
          <p>{campaign.groupSize} 人成团，人数不足将在有效期结束后自动退款。</p>
          <p>当前余额：{formatStarBalance(balance)}</p>
          {actionError ? <p className="group-buy-confirm__error" role="alert">{actionError}</p> : null}
          <Button type="button" onClick={() => void confirmAction()} disabled={submitting}>
            {submitting ? '支付中...' : `确认支付 ${formatPriceAsStars(groupPrice)}`}
          </Button>
        </div>
      </BottomSheet>
    </main>
  );
}
