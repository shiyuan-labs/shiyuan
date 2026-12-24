import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCampaigns } from '../../entities/campaign/api';
import type { HomeCampaign } from '../../entities/home/types';
import { formatDateTime } from '../../shared/format/date';
import { formatPriceAsStars } from '../../shared/format/stars';
import './CampaignPlacement.css';

type CampaignPlacementProps = {
  placement?: string;
  topicSlug?: string;
  title?: string;
  emptyText?: string;
  className?: string;
};

function campaignHref(campaign: HomeCampaign) {
  if (campaign.activityType === 'GroupBuy') return `/activities/${encodeURIComponent(campaign.slug)}`;
  if (campaign.landingPath && campaign.landingPath !== '/') return campaign.landingPath;
  if (campaign.topicSlug) return `/topics/${encodeURIComponent(campaign.topicSlug)}`;
  return '/resources';
}

export function CampaignPlacement({ placement, topicSlug, title, emptyText, className = '' }: CampaignPlacementProps) {
  const [items, setItems] = useState<HomeCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetchCampaigns({ placement, topicSlug })
      .then((payload) => { if (active) setItems(payload); })
      .catch(() => { if (active) { setItems([]); setError('活动加载失败'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [placement, topicSlug]);

  if (loading || error || items.length === 0) {
    if (!emptyText) return null;
    return (
      <section className={`campaign-placement campaign-placement--empty ${className}`.trim()} aria-label={title ?? '活动'}>
        {title ? <h2>{title}</h2> : null}
        <p>{loading ? '活动加载中…' : error || emptyText}</p>
      </section>
    );
  }

  return (
    <section className={`campaign-placement ${className}`.trim()} aria-label={title ?? '活动推荐'}>
      {title ? <div className="campaign-placement__head"><h2>{title}</h2><span>{items.length} 个活动</span></div> : null}
      <div className="campaign-placement__grid">
        {items.map((campaign) => {
          const groupBuy = campaign.activityType === 'GroupBuy';
          const href = campaignHref(campaign);
          return (
            <article className={`campaign-placement__card${groupBuy ? ' campaign-placement__card--group' : ''}`} key={campaign.id}>
              {campaign.coverImage ? (
                <Link to={href} className="campaign-placement__cover" aria-label={campaign.title}>
                  <img src={campaign.coverImage} alt="" loading="lazy" />
                </Link>
              ) : null}
              <div className="campaign-placement__body">
                <span className="campaign-placement__badge">{campaign.badge || (groupBuy ? '拼团活动' : '活动')}</span>
                <h3><Link to={href}>{campaign.title}</Link></h3>
                {campaign.summary ? <p>{campaign.summary}</p> : null}
                {groupBuy ? (
                  <div className="campaign-placement__meta">
                    <strong>{formatPriceAsStars(campaign.groupPrice ?? 0)}</strong>
                    <span>{campaign.groupSize ?? 3} 人成团 · {campaign.groupExpireHours ?? 24} 小时有效</span>
                  </div>
                ) : campaign.endsAt ? (
                  <div className="campaign-placement__meta"><span>截止 {formatDateTime(campaign.endsAt)}</span></div>
                ) : null}
                <div className="campaign-placement__actions">
                  <Link to={href}>{groupBuy ? '去拼团' : '查看活动'}</Link>
                  {campaign.topicSlug && !href.startsWith('/topics/') ? (
                    <Link to={`/topics/${encodeURIComponent(campaign.topicSlug)}`}>关联专题</Link>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
