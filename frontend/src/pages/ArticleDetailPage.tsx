import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchArticleDetail, type ArticleDetail } from '../entities/content/articleApi';
import { Card } from '../shared/ui/Card';
import { PageState } from '../shared/ui/PageState';
import { ResourceCard } from '../widgets/ResourceCard';
import { useArticleDetailPageConfig } from '../entities/pageConfig/pageConfigHooks';
import './ArticlesPage.css';
import '../shared/styles/market-pages.css';
import { formatDateTime } from '../shared/format/date';
import { useSeo } from '../shared/seo/seoStore';
import { absoluteSeoUrl, breadcrumbList, organizationRef } from '../shared/seo/schema';
import { CampaignPlacement } from '../features/campaign/CampaignPlacement';

type DetailState = {
  article: ArticleDetail | null;
  loading: boolean;
  errorMessage: string;
  slugKey: string;
};

function getTypeLabel(type: ArticleDetail['type']) {
  if (type === 'Guide') return '指南';
  if (type === 'Announcement') return '公告';
  return '未知';
}

export default function ArticleDetailPage() {
  const { slug } = useParams();
  const config = useArticleDetailPageConfig();
  const [state, setState] = useState<DetailState>({
    article: null,
    loading: Boolean(slug),
    errorMessage: slug ? '' : config.errorText,
    slugKey: '',
  });
  const isCurrentSlug = state.slugKey === (slug ?? '');
  const isLoading = Boolean(slug) && (state.loading || !isCurrentSlug);
  const errorMessage = isCurrentSlug ? state.errorMessage : '';
  const article = isCurrentSlug ? state.article : null;
  useSeo(article ? {
    title: article.seoTitle || article.title,
    description: article.seoDescription || article.excerpt,
    image: article.coverImage ?? undefined,
    canonicalPath: `/articles/${article.slug}`,
    type: 'article',
    jsonLd: [
      {
        '@type': 'Article',
        headline: article.title,
        description: article.seoDescription || article.excerpt || article.title,
        image: article.coverImage ? [absoluteSeoUrl(article.coverImage)] : undefined,
        datePublished: article.createdAt,
        dateModified: article.createdAt,
        author: organizationRef(),
        publisher: organizationRef(),
        mainEntityOfPage: absoluteSeoUrl(`/articles/${article.slug}`),
      },
      breadcrumbList([
        { name: '首页', path: '/' },
        { name: '教程与公告', path: '/articles' },
        { name: article.title, path: `/articles/${article.slug}` },
      ]),
    ],
  } : null);

  useEffect(() => {
    if (!slug) {
      return;
    }

    let active = true;

    fetchArticleDetail(slug)
      .then((article) => {
        if (active) setState((prev) => ({ ...prev, article, loading: false, errorMessage: '', slugKey: slug }));
      })
      .catch(() => {
        if (active) {
          setState((prev) => ({ ...prev, article: null, loading: false, errorMessage: config.errorText, slugKey: slug }));
        }
      });

    return () => {
      active = false;
    };
  }, [slug]);

  if (isLoading) {
    return <PageState variant="loading" title={config.loadingText} description={config.loadingDescription} />;
  }

  if (errorMessage || !article) {
    return (
      <section className="articles-page">
        <p className="articles-page__state" role="alert">{errorMessage || config.errorText}</p>
        <Link to="/articles">{config.returnLinkText}</Link>
      </section>
    );
  }

  const content = article.content || article.body || article.excerpt || config.noContentText;

  return (
    <main className="articles-page articles-page--detail">
      <Link className="articles-page__back" to="/articles">
        {config.backLinkText}
      </Link>
      <Card as="article" className="articles-page__detail-card">
        {article.coverImage ? <img src={article.coverImage} alt="" className="articles-page__detail-cover" /> : null}
        <div className="articles-page__detail-body">
          <div className="articles-page__badges" aria-label="文章信息">
            {article.isPinned ? <span className="articles-page__badge articles-page__badge--pinned">{config.pinnedBadgeText}</span> : null}
            <span className="articles-page__badge">{getTypeLabel(article.type)}</span>
            <time dateTime={article.createdAt}>{formatDateTime(article.createdAt, '近期发布')}</time>
          </div>
          <h1>{article.title}</h1>
          {article.excerpt ? <p className="articles-page__detail-excerpt">{article.excerpt}</p> : null}
          <div className="articles-page__content">{content}</div>
        </div>
      </Card>
      <CampaignPlacement placement="ArticleDetail" title="相关活动" />
      {article.resources && article.resources.length > 0 ? (
        <section className="articles-page__related" aria-labelledby="article-related-title">
          <div className="articles-page__related-head">
            <h2 id="article-related-title">文中提到的资源</h2>
            <Link to="/resources">查看全部</Link>
          </div>
          <ul className="articles-page__related-list">
            {article.resources.map((resource) => (
              <li key={resource.id}><ResourceCard resource={resource} variant="row" /></li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
