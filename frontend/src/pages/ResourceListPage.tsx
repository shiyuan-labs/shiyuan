import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { fetchResources } from '../entities/resource/api';
import type { Resource, ResourceSearchParams } from '../entities/resource/types';
import { ResourceFilterSheet, type ResourceFilterValue } from '../features/search/ResourceFilterSheet';
import { useResourceSearchParams } from '../features/search/useResourceSearchParams';
import { Button } from '../shared/ui/Button';
import { PagePager } from '../shared/ui/PagePager';
import { useCatalogGrid } from '../shared/hooks/useCatalogGrid';
import { ResourceCard } from '../widgets/ResourceCard';
import { useResourcesPageConfig } from '../entities/pageConfig/pageConfigHooks';
import { CampaignPlacement } from '../features/campaign/CampaignPlacement';
import './ResourceListPage.css';

const CATEGORIES = [
  { id: 'mobile', name: '手游资源', slug: 'mobile' },
  { id: 'pc', name: '端游资源', slug: 'pc' },
  { id: 'web', name: '网站源码', slug: 'web' },
  { id: 'guide', name: '搭建教程', slug: 'guide' },
];

const SORT_LABELS: Record<ResourceSearchParams['sort'], string> = {
  latest: '最新上架',
  sales: '销量优先',
  views: '浏览最多',
  price: '价格从低到高',
  popular: '人气优先',
  price_asc: '价格从低到高',
  price_desc: '价格从高到低',
  relevance: '相关度优先',
};

type ResourceListState = {
  items: Resource[];
  total: number;
  loading: boolean;
  errorMessage: string;
  suggestion?: string | null;
};

function getCategoryName(category?: string) {
  if (!category) return '全部';
  return CATEGORIES.find((item) => item.slug === category)?.name ?? category;
}

export default function ResourceListPage() {
  const config = useResourcesPageConfig();
  const { params, updateParams } = useResourceSearchParams();
  const grid = useCatalogGrid();
  const pageSize = grid.columns * grid.rows;
  const [listState, setListState] = useState<ResourceListState>({
    items: [],
    total: 0,
    loading: true,
    errorMessage: '',
    suggestion: null,
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setListState((current) => ({ ...current, items: [], loading: true, errorMessage: '', suggestion: null }));

    fetchResources({
      category: params.category,
      keyword: params.keyword,
      sort: params.sort,
      page: params.page,
      pageSize,
      minPrice: params.minPrice,
      maxPrice: params.maxPrice,
      vipOnly: params.vipOnly,
      inStock: params.inStock,
    })
      .then((payload) => {
        if (!active) return;
        setListState({
          items: payload.items,
          total: payload.total ?? payload.items.length,
          loading: false,
          errorMessage: '',
          suggestion: payload.suggestion ?? null,
        });
      })
      .catch(() => {
        if (!active) return;
        setListState({ items: [], total: 0, loading: false, errorMessage: '资源加载失败，请稍后重试', suggestion: null });
      });

    return () => { active = false; };
  }, [params.category, params.keyword, params.sort, params.page, params.minPrice, params.maxPrice, params.vipOnly, params.inStock, pageSize]);

  const pageCount = Math.max(1, Math.ceil(listState.total / pageSize));
  const currentPage = Math.min(Math.max(params.page, 1), pageCount);
  const visible = listState.items;
  const summary = useMemo(() => {
    const entries = [`当前分类：${getCategoryName(params.category)}`, `排序：${SORT_LABELS[params.sort]}`];
    if (params.keyword) entries.push(`关键词：${params.keyword}`);
    if (typeof params.minPrice === 'number' || typeof params.maxPrice === 'number') {
      entries.push(`价格：${params.minPrice ?? 0}–${params.maxPrice ?? '不限'}`);
    }
    if (params.vipOnly) entries.push('会员权益');
    if (params.inStock) entries.push('有库存');
    return entries.join(' · ');
  }, [params.category, params.keyword, params.sort, params.minPrice, params.maxPrice, params.vipOnly, params.inStock]);

  function goToPage(page: number) {
    updateParams({ page });
    window.requestAnimationFrame(() => {
      gridRef.current?.scrollIntoView?.({ block: 'start' });
    });
  }

  function selectCategory(category?: string) {
    setListState((current) => ({ ...current, items: [], loading: true, errorMessage: '' }));
    updateParams({ category, page: 1 });
  }

  function applyFilter(value: ResourceFilterValue) {
    setListState((current) => ({ ...current, items: [], loading: true, errorMessage: '' }));
    updateParams({
      category: value.category,
      keyword: value.keyword,
      sort: value.sort,
      page: 1,
      minPrice: value.minPrice ?? null,
      maxPrice: value.maxPrice ?? null,
      vipOnly: value.vipOnly ?? null,
      inStock: value.inStock ?? null,
    });
    setFilterOpen(false);
  }

  return (
    <main className="resource-list-page">
      <section className="resource-list-hero" aria-labelledby="resource-list-title">
        <div>
          <h1 id="resource-list-title">{config.heroTitle}</h1>
          <p className="resource-list-hero__description">{config.heroDescription}</p>
        </div>
        <div className="resource-list-hero__count" aria-label={`${listState.total} 个在售货源`}>
          <strong>{listState.loading ? '—' : listState.total}</strong>
          <span>个在售货源</span>
        </div>
      </section>

      <CampaignPlacement placement="ResourceList" title="当前活动" />

      <section className="resource-list-toolbar" aria-label="资源筛选">
        <div className="resource-list-categories" role="list" aria-label="分类快捷筛选">
          <button
            type="button"
            className={`resource-list-chip${!params.category ? ' resource-list-chip--active' : ''}`}
            aria-pressed={!params.category}
            onClick={() => selectCategory(undefined)}
          >
            全部
          </button>
          {CATEGORIES.map((category) => (
            <button
              type="button"
              className={`resource-list-chip${params.category === category.slug ? ' resource-list-chip--active' : ''}`}
              aria-pressed={params.category === category.slug}
              onClick={() => selectCategory(category.slug)}
              key={category.id}
            >
              {category.name}
            </button>
          ))}
          <Link className="resource-list-categories__all" to="/categories">全部分类</Link>
        </div>

        <div className="resource-list-summary-row">
          <p className="resource-list-summary">{summary}</p>
          <Button type="button" variant="secondary" onClick={() => setFilterOpen(true)}>
            筛选
          </Button>
        </div>
      </section>

      <div ref={gridRef} className="resource-list-grid-wrap">
        {listState.errorMessage ? <p className="resource-list-state" role="alert">{listState.errorMessage}</p> : null}
        {listState.loading ? <p className="resource-list-state">{config.loadingText}</p> : null}
        {!listState.loading && !listState.errorMessage && listState.items.length === 0 ? (
          <div className="resource-list-state">
            <p>{config.emptyText}</p>
            {listState.suggestion ? (
              <p>你是不是想搜
                <button type="button" className="resource-list-suggestion" onClick={() => updateParams({ keyword: listState.suggestion, page: 1 })}>
                  {listState.suggestion}
                </button>
                ？
              </p>
            ) : null}
          </div>
        ) : null}

        {visible.length > 0 ? (
          <ul
            className="resource-list-grid"
            aria-label="资源列表"
            style={{ '--catalog-columns': grid.columns } as CSSProperties}
          >
            {visible.map((resource) => (
              <li key={resource.id}>
                <ResourceCard resource={resource} variant="market" />
              </li>
            ))}
          </ul>
        ) : null}

        <PagePager
          page={currentPage}
          pageCount={pageCount}
          onPageChange={goToPage}
          ariaLabel="资源列表分页"
        />
      </div>

      <ResourceFilterSheet
        open={filterOpen}
        categories={CATEGORIES}
        value={params}
        onApply={applyFilter}
        onClose={() => setFilterOpen(false)}
      />
    </main>
  );
}
