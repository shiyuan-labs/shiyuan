import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RequireAuth } from '../features/auth/RequireAuth';
import { fetchFavoriteBundles, type BundleDto } from '../entities/bundle/api';
import { fetchFavoriteResources } from '../entities/order/api';
import { formatPriceAsStars } from '../shared/format/stars';
import type { FavoriteResource } from '../entities/order/types';
import type { ResourceCardData } from '../entities/resource/types';
import { CollectionRail, type CollectionRailGroup } from '../shared/ui/CollectionRail';
import { PageState } from '../shared/ui/PageState';
import { ResourceCard } from '../widgets/ResourceCard';
import '../shared/ui/CollectionPage.css';
import '../shared/styles/market-pages.css';

const CATEGORY_DEFS = [
  { slug: 'mobile', label: '手游资源' },
  { slug: 'pc', label: '端游资源' },
  { slug: 'web', label: '网站源码' },
  { slug: 'guide', label: '搭建教程' },
];

function categorySlug(resource: FavoriteResource) {
  if (!resource.category) return 'other';
  return typeof resource.category === 'string' ? resource.category : resource.category.slug;
}

function toCardData(resource: FavoriteResource): ResourceCardData {
  return {
    id: resource.id,
    slug: resource.slug,
    title: resource.title,
    price: resource.price ?? resource.currentPrice ?? 0,
    memberPrice: resource.memberPrice,
    currentPrice: resource.currentPrice,
    vipFree: resource.vipFree,
    lifetimeMemberFree: resource.lifetimeMemberFree,
    consignment: resource.consignment,
    purchased: resource.purchased,
    coverImage: resource.coverImage,
    category: resource.category,
    tags: resource.tags,
    sales: resource.sales,
    inventoryAvailable: resource.inventoryAvailable,
  };
}

function FavoritesContent() {
  const [favorites, setFavorites] = useState<FavoriteResource[]>([]);
  const [favoriteBundles, setFavoriteBundles] = useState<BundleDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeKey, setActiveKey] = useState('all');

  useEffect(() => {
    let active = true;
    Promise.all([fetchFavoriteResources(), fetchFavoriteBundles()])
      .then(([items, bundles]) => {
        if (!active) return;
        setFavorites(items);
        setFavoriteBundles(bundles);
      })
      .catch(() => {
        if (active) setError('收藏加载失败，请稍后重试。');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo<CollectionRailGroup[]>(() => {
    const counts = new Map<string, number>();
    favorites.forEach((resource) => {
      const slug = categorySlug(resource);
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    });

    return [
      { key: 'all', label: '全部资源', count: favorites.length + favoriteBundles.length },
      {
        key: 'independent',
        label: '独立资源',
        count: favorites.length,
        children: CATEGORY_DEFS.map((category) => ({
          key: category.slug,
          label: category.label,
          count: counts.get(category.slug) ?? 0,
        })),
      },
      { key: 'bundles', label: '组合包资源', count: favoriteBundles.length },
    ];
  }, [favoriteBundles.length, favorites]);

  const activeLabel = useMemo(() => {
    for (const group of groups) {
      if (group.key === activeKey) return group.label;
      const child = group.children?.find((item) => item.key === activeKey);
      if (child) return child.label;
    }
    return '全部资源';
  }, [activeKey, groups]);

  const visible = useMemo(() => {
    if (activeKey === 'bundles') return [];
    if (activeKey === 'all' || activeKey === 'independent') return favorites;
    return favorites.filter((resource) => categorySlug(resource) === activeKey);
  }, [activeKey, favorites]);
  const visibleBundles = activeKey === 'all' || activeKey === 'bundles' ? favoriteBundles : [];
  const totalVisible = visible.length + visibleBundles.length;
  const totalFavorites = favorites.length + favoriteBundles.length;

  return (
    <main className="collection-page">
      <header className="collection-head">
        <h1>收藏</h1>
        <p>{totalFavorites > 0 ? `${favorites.length} 个资源，${favoriteBundles.length} 个组合包` : '把想再看的货源放在这里'}</p>
      </header>

      <div className="collection-body">
        <CollectionRail
          label="收藏分类"
          groups={groups}
          activeKey={activeKey}
          onSelect={setActiveKey}
        />

        <section className="collection-content">
          <div className="collection-content__head">
            <h2>{activeLabel}</h2>
            <span>{totalVisible} 项</span>
          </div>

          {loading ? <PageState variant="loading" title="正在加载收藏" /> : null}
          {error ? <PageState variant="error" title="收藏加载失败" description={error} /> : null}

          {!loading && !error && totalFavorites === 0 ? (
            <div className="collection-empty">
              <p>还没有收藏。打开资源或组合包详情，点“收藏”就会出现在这里。</p>
              <Link to="/">回首页看货源</Link>
            </div>
          ) : null}

          {!loading && !error && totalFavorites > 0 && totalVisible === 0 ? (
            <div className="collection-empty">
              <p>这个分类还没有收藏。</p>
              <button type="button" onClick={() => setActiveKey('all')}>看全部收藏</button>
            </div>
          ) : null}

          {!loading && !error && visible.length > 0 ? (
            <div className="collection-list">
              {activeKey === 'all' && visibleBundles.length > 0 ? <h3 className="collection-subhead">独立资源</h3> : null}
              {visible.map((resource) => (
                <div key={resource.id} className="collection-resource">
                  <ResourceCard resource={toCardData(resource)} variant="row" />
                </div>
              ))}
            </div>
          ) : null}

          {!loading && !error && visibleBundles.length > 0 ? (
            <div className="collection-bundles">
              {visible.length > 0 ? <h3 className="collection-subhead">组合包</h3> : null}
              {visibleBundles.map((bundle) => {
                const hasDeduction = !bundle.purchased
                  && ((bundle.ownedResourceCount ?? 0) > 0 || (bundle.vipFreeResourceCount ?? 0) > 0);
                return (
                  <article className="collection-bundle" key={bundle.id}>
                    <p className="collection-bundle__kind">组合包</p>
                    <h3>
                      <Link to={`/bundles/${encodeURIComponent(bundle.slug)}`}>{bundle.title}</Link>
                    </h3>
                    <p className="collection-bundle__meta">
                      {bundle.includedResourceCount ?? bundle.resourceIds?.length ?? 0} 个资源 ·{' '}
                      {hasDeduction
                        ? `会员抵扣后 ${formatPriceAsStars(bundle.remainingPrice)}`
                        : `当前价 ${formatPriceAsStars(bundle.currentPrice)}`}
                    </p>
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}

export default function FavoritesPage() {
  return (
    <RequireAuth>
      <FavoritesContent />
    </RequireAuth>
  );
}
