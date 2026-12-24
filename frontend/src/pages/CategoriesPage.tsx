import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchPublicCategories, type PublicCategory } from '../entities/resource/categoryApi';
import { useSeo } from '../shared/seo/seoStore';
import { absoluteSeoUrl, breadcrumbList } from '../shared/seo/schema';
import './CategoriesPage.css';

type PageState = {
  categories: PublicCategory[];
  loading: boolean;
  error: string;
};

export default function CategoriesPage() {
  const [state, setState] = useState<PageState>({ categories: [], loading: true, error: '' });

  useEffect(() => {
    let active = true;
    fetchPublicCategories()
      .then((categories) => {
        if (active) setState({ categories, loading: false, error: '' });
      })
      .catch(() => {
        if (active) setState({ categories: [], loading: false, error: '分类加载失败，请稍后重试' });
      });
    return () => { active = false; };
  }, []);

  useSeo({
    title: '资源分类',
    description: '按分类浏览拾源 SRC.BEST 的手游资源、端游资源、网站源码和搭建教程。',
    canonicalPath: '/categories',
    jsonLd: [
      {
        '@type': 'CollectionPage',
        name: '资源分类',
        description: '按分类浏览拾源 SRC.BEST 的资源。',
        url: absoluteSeoUrl('/categories'),
      },
      breadcrumbList([
        { name: '首页', path: '/' },
        { name: '资源分类', path: '/categories' },
      ]),
    ],
  });

  return (
    <main className="categories-page">
      <header className="categories-page__hero">
        <p className="page-eyebrow">资源导航</p>
        <h1>资源分类</h1>
        <p>按游戏类型和建站需求浏览资源，进入分类页查看该类目下的最新货源。</p>
      </header>

      {state.loading ? <p className="categories-page__state">分类加载中...</p> : null}
      {state.error ? <p className="categories-page__state" role="alert">{state.error}</p> : null}
      {!state.loading && !state.error ? (
        <ul className="categories-page__list" aria-label="资源分类列表">
          {state.categories.map((category) => (
            <li key={category.id}>
              <Link to={`/categories/${encodeURIComponent(category.slug)}`}>
                <strong>{category.name}</strong>
                <span>{category.description || `查看${category.name}分类下的全部资源`}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
