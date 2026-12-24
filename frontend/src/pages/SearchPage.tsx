import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PagePager } from '../shared/ui/PagePager';
import { useCatalogGrid } from '../shared/hooks/useCatalogGrid';
import { fetchResources } from '../entities/resource/api';
import type { Resource, ResourceSort } from '../entities/resource/types';
import { useSearchPageConfig } from '../entities/pageConfig/pageConfigHooks';
import { SearchInputPanel } from '../features/search/SearchInputPanel';
import { getRecentSearches, saveRecentSearch } from '../features/search/searchStorage';
import { ResourceCard } from '../widgets/ResourceCard';
import { SearchDiscoveryPanel } from '../widgets/SearchDiscoveryPanel';
import './SearchPage.css';

type SearchState = {
  queryKey: string;
  resources: Resource[];
  total?: number;
  loading: boolean;
  errorMessage: string;
  suggestion?: string | null;
};

type SearchFilters = {
  sort: ResourceSort;
  minPrice?: number;
  maxPrice?: number;
  vipOnly?: boolean;
  inStock?: boolean;
};

const PRICE_RANGES: Array<{ label: string; minPrice?: number; maxPrice?: number }> = [
  { label: '全部价格' },
  { label: '0–50', minPrice: 0, maxPrice: 50 },
  { label: '50–100', minPrice: 50, maxPrice: 100 },
  { label: '100–200', minPrice: 100, maxPrice: 200 },
  { label: '200+', minPrice: 200 },
];

const SORT_OPTIONS: Array<{ value: ResourceSort; label: string }> = [
  { value: 'relevance', label: '相关度优先' },
  { value: 'latest', label: '最新上架' },
  { value: 'sales', label: '销量优先' },
  { value: 'price_asc', label: '价格从低到高' },
];

function readFilters(searchParams: URLSearchParams): SearchFilters {
  const minPrice = Number(searchParams.get('minPrice'));
  const maxPrice = Number(searchParams.get('maxPrice'));
  const sort = searchParams.get('sort');
  return {
    sort: SORT_OPTIONS.some((option) => option.value === sort) ? sort as ResourceSort : 'relevance',
    minPrice: Number.isFinite(minPrice) && searchParams.has('minPrice') ? minPrice : undefined,
    maxPrice: Number.isFinite(maxPrice) && searchParams.has('maxPrice') ? maxPrice : undefined,
    vipOnly: searchParams.get('vipOnly') === 'true' || undefined,
    inStock: searchParams.get('inStock') === 'true' || undefined,
  };
}

export default function SearchPage() {
  const config = useSearchPageConfig();
  const [searchParams, setSearchParams] = useSearchParams();
  const keyword = useMemo(() => searchParams.get('q')?.trim() ?? '', [searchParams]);
  const tag = useMemo(() => searchParams.get('tag')?.trim() ?? '', [searchParams]);
  const queryKey = keyword || (tag ? `tag:${tag}` : '');
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const requestedPage = Number(searchParams.get('page') ?? '1');
  const safeRequestedPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const [draftKeywordState, setDraftKeywordState] = useState({ urlKeyword: keyword, value: keyword });
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const grid = useCatalogGrid();
  const pageSize = grid.columns * grid.rows;
  const resultsRef = useRef<HTMLElement>(null);
  const [fallback, setFallback] = useState<Resource[]>([]);
  const [searchState, setSearchState] = useState<SearchState>({
    queryKey: '',
    resources: [],
    total: undefined,
    loading: false,
    errorMessage: '',
    suggestion: null,
  });

  useEffect(() => {
    if (!queryKey) {
      return;
    }

    let active = true;

    fetchResources({
      ...(keyword ? { keyword } : {}),
      ...(tag ? { tag } : {}),
      page: safeRequestedPage,
      pageSize,
      sort: filters.sort,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      vipOnly: filters.vipOnly,
      inStock: filters.inStock,
    })
      .then((payload) => {
        if (!active) {
          return;
        }

        setSearchState({
          queryKey,
          resources: payload.items,
          total: payload.total ?? payload.items.length,
          loading: false,
          errorMessage: '',
          suggestion: payload.suggestion ?? null,
        });
      })
      .catch(() => {
        if (active) {
          setSearchState({
            queryKey,
            resources: [],
            total: undefined,
            loading: false,
            errorMessage: config.errorText,
            suggestion: null,
          });
        }
      });

    return () => {
      active = false;
    };
  }, [queryKey, keyword, tag, safeRequestedPage, pageSize, filters.sort, filters.minPrice, filters.maxPrice, filters.vipOnly, filters.inStock]);

  const submitKeyword = useCallback(
    (nextKeyword: string) => {
      const normalizedKeyword = nextKeyword.trim();
      if (!normalizedKeyword) {
        return;
      }

      saveRecentSearch(normalizedKeyword);
      setRecentSearches(getRecentSearches());
      setSearchState({ queryKey: normalizedKeyword, resources: [], total: undefined, loading: true, errorMessage: '', suggestion: null });
      setSearchParams({ q: normalizedKeyword });
    },
    [setSearchParams],
  );

  const draftKeyword = draftKeywordState.urlKeyword === keyword ? draftKeywordState.value : keyword;
  const effectiveSearchState: SearchState = queryKey
    ? searchState.queryKey === queryKey
      ? searchState
      : { queryKey, resources: [], total: undefined, loading: true, errorMessage: '', suggestion: null }
    : { queryKey: '', resources: [], total: undefined, loading: false, errorMessage: '', suggestion: null };
  const resultTotal = effectiveSearchState.total ?? effectiveSearchState.resources.length;
  const pageCount = Math.max(1, Math.ceil(resultTotal / pageSize));
  const currentPage = Math.min(safeRequestedPage, pageCount);
  const visibleResources = effectiveSearchState.resources;

  function updateFilter(updates: Partial<SearchFilters>) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined || value === null) next.delete(key);
      else next.set(key, String(value));
    });
    next.delete('page');
    setSearchParams(next);
  }

  function toggleFlag(key: 'vipOnly' | 'inStock') {
    updateFilter({ [key]: filters[key] ? undefined : true });
  }

  function isPriceRangeActive(range: (typeof PRICE_RANGES)[number]) {
    return filters.minPrice === range.minPrice && filters.maxPrice === range.maxPrice;
  }

  useEffect(() => {
    if (!queryKey || effectiveSearchState.loading || effectiveSearchState.errorMessage || effectiveSearchState.resources.length > 0) {
      setFallback([]);
      return;
    }
    let active = true;
    fetchResources({ sort: 'popular', pageSize: 4 })
      .then((payload) => { if (active) setFallback(payload.items); })
      .catch(() => { if (active) setFallback([]); });
    return () => { active = false; };
  }, [queryKey, effectiveSearchState.loading, effectiveSearchState.errorMessage, effectiveSearchState.resources.length]);

  function goToPage(nextPage: number) {
    const next = new URLSearchParams(searchParams);
    if (nextPage <= 1) next.delete('page');
    else next.set('page', String(nextPage));
    setSearchParams(next);
    window.requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView?.({ block: 'start' });
    });
  }

  return (
    <main className="search-page">
      <section className="search-page__hero" aria-labelledby="search-page-title">
        <h1 id="search-page-title">{config.heroTitle}</h1>
        <p className="search-page__description">{config.heroDescription}</p>
      </section>

      <SearchInputPanel
        value={draftKeyword}
        recentSearches={recentSearches}
        onChange={(nextKeyword) => setDraftKeywordState({ urlKeyword: keyword, value: nextKeyword })}
        onSubmit={submitKeyword}
        placeholder={config.searchPlaceholder}
      />

      {queryKey ? (
        <section ref={resultsRef} className="search-page__results" aria-labelledby="search-results-title">
          <div className="search-page__results-header">
            <h2 id="search-results-title">{tag && !keyword ? `标签：${tag}` : config.resultTitle}</h2>
            <p>共找到 {resultTotal} 个资源结果</p>
          </div>
          {tag && keyword ? <p className="search-page__active-tag">标签筛选：{tag}</p> : null}

          <div className="search-page__filters" role="group" aria-label="搜索结果筛选">
            {PRICE_RANGES.map((range) => (
              <button
                type="button"
                key={range.label}
                className={`search-page__filter-chip${isPriceRangeActive(range) ? ' search-page__filter-chip--active' : ''}`}
                aria-pressed={isPriceRangeActive(range)}
                onClick={() => updateFilter({ minPrice: range.minPrice, maxPrice: range.maxPrice })}
              >
                {range.label}
              </button>
            ))}
            <button type="button" className={`search-page__filter-chip${filters.vipOnly ? ' search-page__filter-chip--active' : ''}`} aria-pressed={Boolean(filters.vipOnly)} onClick={() => toggleFlag('vipOnly')}>会员权益</button>
            <button type="button" className={`search-page__filter-chip${filters.inStock ? ' search-page__filter-chip--active' : ''}`} aria-pressed={Boolean(filters.inStock)} onClick={() => toggleFlag('inStock')}>有库存</button>
            <label className="search-page__sort">
              排序
              <select value={filters.sort} onChange={(event) => updateFilter({ sort: event.target.value as ResourceSort })}>
                {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
          </div>

          {effectiveSearchState.errorMessage ? (
            <p className="search-page__state" role="alert">
              {effectiveSearchState.errorMessage}
            </p>
          ) : null}
          {effectiveSearchState.loading ? <p className="search-page__state">{config.loadingText}</p> : null}
          {!effectiveSearchState.loading && !effectiveSearchState.errorMessage && effectiveSearchState.resources.length === 0 ? (
            <div className="search-page__empty">
              <p className="search-page__state">{config.noResultText}</p>
              {effectiveSearchState.suggestion ? (
                <p className="search-page__empty-hint">你是不是想搜
                  <button type="button" className="search-page__suggestion" onClick={() => submitKeyword(effectiveSearchState.suggestion!)}>
                    {effectiveSearchState.suggestion}
                  </button>
                  ？
                </p>
              ) : null}
              <p className="search-page__empty-hint">可以调整价格或会员筛选，也可以看看这些热门资源。</p>
              {fallback.length ? (
                <ul className="search-page__resource-list" aria-label="热门资源推荐" style={{ '--catalog-columns': grid.columns } as CSSProperties}>
                  {fallback.map((resource) => (
                    <li key={resource.id}><ResourceCard resource={resource} variant="market" /></li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {visibleResources.length > 0 ? (
            <ul
              className="search-page__resource-list"
              aria-label="资源搜索结果"
              style={{ '--catalog-columns': grid.columns } as CSSProperties}
            >
              {visibleResources.map((resource) => (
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
            ariaLabel="搜索结果分页"
          />
        </section>
      ) : null}

      {queryKey ? <SearchDiscoveryPanel /> : null}
    </main>
  );
}
