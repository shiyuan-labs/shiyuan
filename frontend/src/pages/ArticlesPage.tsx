import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchArticles, normalizeArticleType, type ArticleListItem, type ArticleType } from '../entities/content/articleApi';
import { Card } from '../shared/ui/Card';
import { useArticlesPageConfig } from '../entities/pageConfig/pageConfigHooks';
import './ArticlesPage.css';
import '../shared/styles/market-pages.css';
import { formatDateTime } from '../shared/format/date';

type ArticlesState = {
  articles: ArticleListItem[];
  loading: boolean;
  errorMessage: string;
  typeKey: string;
};

const TYPE_FILTERS: Array<{ label: string; value?: ArticleType }> = [
  { label: '全部' },
  { label: '指南', value: 'Guide' },
  { label: '公告', value: 'Announcement' },
];

function getTypeLabel(type?: ArticleType) {
  if (type === 'Guide') return '指南';
  if (type === 'Announcement') return '公告';
  return '未知';
}

export default function ArticlesPage() {
  const config = useArticlesPageConfig();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedType = useMemo(() => normalizeArticleType(searchParams.get('type')), [searchParams]);
  const selectedTypeKey = selectedType ?? 'all';
  const [state, setState] = useState<ArticlesState>({ articles: [], loading: true, errorMessage: '', typeKey: '' });
  const isCurrentType = state.typeKey === selectedTypeKey;
  const isLoading = state.loading || !isCurrentType;
  const errorMessage = isCurrentType ? state.errorMessage : '';
  const articles = isCurrentType ? state.articles : [];

  useEffect(() => {
    let active = true;

    fetchArticles({ type: selectedType })
      .then((articles) => {
        if (active) setState({ articles, loading: false, errorMessage: '', typeKey: selectedTypeKey });
      })
      .catch(() => {
        if (active) {
          setState({ articles: [], loading: false, errorMessage: config.errorText, typeKey: selectedTypeKey });
        }
      });

    return () => {
      active = false;
    };
  }, [selectedType, selectedTypeKey]);

  function selectType(type?: ArticleType) {
    setState({ articles: [], loading: true, errorMessage: '', typeKey: type ?? 'all' });
    if (type) setSearchParams({ type });
    else setSearchParams({});
  }

  return (
    <main className="articles-page">
      <section className="articles-page__hero" aria-labelledby="articles-title">
        <p className="articles-page__eyebrow">{config.heroEyebrow}</p>
        <h1 id="articles-title">{config.heroTitle}</h1>
        <p>{config.heroDescription}</p>
      </section>

      <section className="articles-page__filters" aria-label="文章类型筛选">
        {TYPE_FILTERS.map((filter) => (
          <button
            key={filter.label}
            type="button"
            className={`articles-page__filter${selectedType === filter.value ? ' articles-page__filter--active' : ''}`}
            aria-pressed={selectedType === filter.value}
            onClick={() => selectType(filter.value)}
          >
            {filter.label}
          </button>
        ))}
      </section>

      {errorMessage ? <p className="articles-page__state" role="alert">{errorMessage}</p> : null}
      {isLoading ? <p className="articles-page__state">{config.loadingText}</p> : null}
      {!isLoading && !errorMessage && articles.length === 0 ? (
        <p className="articles-page__state">{config.emptyText}</p>
      ) : null}

      {!isLoading && !errorMessage && articles.length > 0 ? (
        <ul className="articles-page__list" aria-label="文章列表">
          {articles.map((article) => (
            <li key={article.id}>
              <Card as="article" className="articles-page__card">
                {article.coverImage ? <img src={article.coverImage} alt="" className="articles-page__cover" /> : null}
                <div className="articles-page__card-body">
                  <div className="articles-page__badges" aria-label="文章标签">
                    {article.isPinned ? <span className="articles-page__badge articles-page__badge--pinned">置顶</span> : null}
                    <span className="articles-page__badge">{getTypeLabel(article.type)}</span>
                    <time dateTime={article.createdAt}>{formatDateTime(article.createdAt, '近期发布')}</time>
                  </div>
                  <h2>
                    <Link to={`/articles/${encodeURIComponent(article.slug)}`}>{article.title}</Link>
                  </h2>
                  {article.excerpt ? <p>{article.excerpt}</p> : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
