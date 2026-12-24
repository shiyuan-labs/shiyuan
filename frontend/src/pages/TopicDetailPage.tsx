import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchTopicDetail, type TopicDetailPayload } from '../entities/content/topicApi';
import { ResourceCard } from '../widgets/ResourceCard';
import { Card } from '../shared/ui/Card';
import { PageState } from '../shared/ui/PageState';
import { useTopicDetailPageConfig } from '../entities/pageConfig/pageConfigHooks';
import './TopicsPage.css';
import '../shared/styles/market-pages.css';
import { useSeo } from '../shared/seo/seoStore';
import { absoluteSeoUrl, breadcrumbList } from '../shared/seo/schema';
import { CampaignPlacement } from '../features/campaign/CampaignPlacement';

type DetailState = {
  payload: TopicDetailPayload | null;
  loading: boolean;
  errorMessage: string;
  slugKey: string;
};

const allowedCtaPaths = [
  '/',
  '/resources',
  '/search',
  '/bundles',
  '/vip',
  '/articles',
  '/topics',
  '/qa',
  '/dashboard',
];

function sanitizeTopicCtaLink(link?: string) {
  if (!link) return '';
  if (link.includes('#') || link.includes('://') || link.startsWith('//')) return '';
  if (!link.startsWith('/')) return '';

  const [path = ''] = link.split('?');
  const lowerPath = path.toLowerCase();
  const isAllowedPath = allowedCtaPaths.some((allowedPath) => {
    if (allowedPath === '/') return lowerPath === '/';
    return lowerPath === allowedPath || lowerPath.startsWith(`${allowedPath}/`);
  });

  return isAllowedPath ? link : '';
}

export default function TopicDetailPage() {
  const { slug } = useParams();
  const config = useTopicDetailPageConfig();
  const [state, setState] = useState<DetailState>({
    payload: null,
    loading: Boolean(slug),
    errorMessage: slug ? '' : config.errorText,
    slugKey: '',
  });
  const isCurrentSlug = state.slugKey === (slug ?? '');
  const isLoading = Boolean(slug) && (state.loading || !isCurrentSlug);
  const errorMessage = isCurrentSlug ? state.errorMessage : '';
  const payload = isCurrentSlug ? state.payload : null;
  useSeo(payload ? {
    title: payload.topic.heroTitle || payload.topic.title,
    description: payload.topic.summary,
    image: payload.topic.coverImage ?? undefined,
    canonicalPath: `/topics/${payload.topic.slug}`,
    type: 'website',
    jsonLd: [
      {
        '@type': 'CollectionPage',
        name: payload.topic.heroTitle || payload.topic.title,
        description: payload.topic.summary || payload.topic.title,
        url: absoluteSeoUrl(`/topics/${payload.topic.slug}`),
        image: payload.topic.coverImage ? [absoluteSeoUrl(payload.topic.coverImage)] : undefined,
        isPartOf: { '@type': 'WebSite', name: '拾源 SRC.BEST', url: absoluteSeoUrl('/') },
      },
      breadcrumbList([
        { name: '首页', path: '/' },
        { name: '专题', path: '/topics' },
        { name: payload.topic.title, path: `/topics/${payload.topic.slug}` },
      ]),
    ],
  } : null);

  useEffect(() => {
    if (!slug) return;

    let active = true;

    fetchTopicDetail(slug)
      .then((payload) => {
        if (active) setState({ payload, loading: false, errorMessage: '', slugKey: slug });
      })
      .catch(() => {
        if (active) setState({ payload: null, loading: false, errorMessage: config.errorText, slugKey: slug });
      });

    return () => {
      active = false;
    };
  }, [slug]);

  if (isLoading) {
    return <PageState variant="loading" title={config.loadingTitle} description={config.loadingDescription} />;
  }

  if (errorMessage || !payload) {
    return (
      <section className="topics-page">
        <p className="topics-page__state" role="alert">{errorMessage || config.errorText}</p>
        <Link className="topics-page__back" to="/topics">{config.backLinkText}</Link>
      </section>
    );
  }

  const { topic, resources } = payload;
  const heroTitle = topic.heroTitle || topic.title;
  const heroSubtitle = topic.heroSubtitle || topic.summary;
  const body = topic.content || topic.summary || config.emptyContent;
  const safeCtaLink = sanitizeTopicCtaLink(topic.ctaLink);

  return (
    <main className="topics-page topics-page--detail">
      <Link className="topics-page__back" to="/topics">{config.backLinkText}</Link>
      <section className="topics-page__hero topics-page__hero--detail" aria-labelledby="topic-detail-title">
        <p className="topics-page__eyebrow">{config.heroEyebrow}</p>
        <div className="topics-page__badges" aria-label="专题标签">
          {topic.isFeatured ? <span className="topics-page__badge topics-page__badge--featured">Featured</span> : null}
          {topic.badge ? <span className="topics-page__badge">{topic.badge}</span> : null}
        </div>
        <h1 id="topic-detail-title">{heroTitle}</h1>
        {heroSubtitle ? <p>{heroSubtitle}</p> : null}
      </section>

      <CampaignPlacement topicSlug={topic.slug} title="关联活动" />

      <Card as="article" className="topics-page__detail-card">
        {topic.coverImage ? <img src={topic.coverImage} alt="" className="topics-page__detail-cover" decoding="async" /> : null}
        <div className="topics-page__detail-body">
          <div className="topics-page__content">{body}</div>
          {topic.ctaText && safeCtaLink ? (
            <a className="topics-page__cta" href={safeCtaLink}>{topic.ctaText}</a>
          ) : null}
        </div>
      </Card>

      <section className="topics-page__resources" aria-labelledby="topic-resources-title">
        <h2 id="topic-resources-title">{config.sectionResources}</h2>
        {resources.length > 0 ? (
          <ul className="topics-page__resource-list" aria-label="关联资源">
            {resources.map((resource) => (
              <li key={resource.id}>
                <ResourceCard resource={resource} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="topics-page__state">{config.emptyResources}</p>
        )}
      </section>
    </main>
  );
}
