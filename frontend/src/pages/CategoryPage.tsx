import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchResources } from '../entities/resource/api';
import { fetchPublicCategories, type PublicCategory } from '../entities/resource/categoryApi';
import type { Resource } from '../entities/resource/types';
import { ResourceCard } from '../widgets/ResourceCard';
import { useSeo } from '../shared/seo/seoStore';
import { absoluteSeoUrl, breadcrumbList } from '../shared/seo/schema';
import './CategoriesPage.css';

type PageState = {
  category: PublicCategory | null;
  resources: Resource[];
  loading: boolean;
  error: string;
};

const PAGE_SIZE = 24;

export default function CategoryPage() {
  const { slug } = useParams();
  const [state, setState] = useState<PageState>({
    category: null,
    resources: [],
    loading: true,
    error: '',
  });

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setState({ category: null, resources: [], loading: true, error: '' });

    Promise.all([
      fetchPublicCategories(),
      fetchResources({ category: slug, page: 1, pageSize: PAGE_SIZE, sort: 'latest' }),
    ])
      .then(([categories, payload]) => {
        if (!active) return;
        const category = categories.find((item) => item.slug === slug) ?? null;
        setState({
          category,
          resources: category ? payload.items : [],
          loading: false,
          error: category ? '' : '分类不存在或已下线',
        });
      })
      .catch(() => {
        if (active) setState({ category: null, resources: [], loading: false, error: '分类资源加载失败，请稍后重试' });
      });

    return () => { active = false; };
  }, [slug]);

  const categoryName = state.category?.name ?? '';
  const categoryTitle = categoryName ? `${categoryName}分类` : '资源分类';
  useSeo(state.category ? {
    title: categoryTitle,
    description: state.category.description || `浏览拾源 SRC.BEST 的${categoryName}资源，支持在线购买和网盘交付。`,
    canonicalPath: `/categories/${state.category.slug}`,
    jsonLd: [
      {
        '@type': 'CollectionPage',
        name: categoryTitle,
        description: state.category.description || `浏览${categoryName}资源。`,
        url: absoluteSeoUrl(`/categories/${state.category.slug}`),
        isPartOf: { '@type': 'WebSite', name: '拾源 SRC.BEST', url: absoluteSeoUrl('/') },
      },
      breadcrumbList([
        { name: '首页', path: '/' },
        { name: '资源分类', path: '/categories' },
        { name: categoryName, path: `/categories/${state.category.slug}` },
      ]),
    ],
  } : null);

  if (state.loading) {
    return <main className="categories-page"><p className="categories-page__state">分类资源加载中...</p></main>;
  }

  if (state.error || !state.category) {
    return (
      <main className="categories-page">
        <p className="categories-page__state" role="alert">{state.error || '分类不存在'}</p>
        <p><Link to="/categories">返回资源分类</Link>，或去 <Link to="/resources">资源商城</Link> 看看。</p>
      </main>
    );
  }

  return (
    <main className="categories-page">
      <header className="categories-page__hero">
        <p className="page-eyebrow">
          <Link to="/categories">资源分类</Link>
        </p>
        <h1>{categoryTitle}</h1>
        <p>{state.category.description || `浏览${categoryName}分类下的最新资源，支持在线购买和网盘交付。`}</p>
      </header>

      {state.resources.length > 0 ? (
        <ul className="categories-page__resources" aria-label={`${categoryName}资源列表`}>
          {state.resources.map((resource) => (
            <li key={resource.id}>
              <ResourceCard resource={resource} variant="market" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="categories-page__state">该分类暂时没有在售资源。</p>
      )}

      <p className="categories-page__more">
        <Link to={`/resources?category=${encodeURIComponent(state.category.slug)}`}>查看全部{categoryName}资源</Link>
      </p>
    </main>
  );
}
