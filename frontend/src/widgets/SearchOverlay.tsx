import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { fetchResources } from '../entities/resource/api';
import type { Resource } from '../entities/resource/types';
import { getRecentSearches, saveRecentSearch } from '../features/search/searchStorage';
import { Icon } from '../shared/ui/Icon';
import { useBodyScrollLock } from '../shared/ui/useBodyScrollLock';
import { ResourceCard } from '../widgets/ResourceCard';
import { PagePager } from '../shared/ui/PagePager';
import { useCatalogGrid } from '../shared/hooks/useCatalogGrid';
import './SearchOverlay.css';

type SearchOverlayProps = {
  open: boolean;
  onClose: () => void;
};

export function SearchOverlay({ open, onClose }: SearchOverlayProps) {
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [results, setResults] = useState<Resource[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [recent, setRecent] = useState<string[]>(() => getRecentSearches());
  const [page, setPage] = useState(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const grid = useCatalogGrid();
  const pageSize = grid.columns * grid.rows;
  const requestRef = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSubmitted('');
      setResults([]);
      setTotal(0);
      setError('');
      setLoading(false);
      setPage(1);
      return;
    }

    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  async function loadSearch(keyword: string, nextPage: number) {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setPage(nextPage);
    setLoading(true);
    setError('');

    try {
      const payload = await fetchResources({ keyword, page: nextPage, pageSize, sort: 'latest' });
      if (requestRef.current !== requestId) return;
      setResults(payload.items);
      setTotal(payload.total ?? payload.items.length);
    } catch {
      if (requestRef.current !== requestId) return;
      setResults([]);
      setTotal(0);
      setError('搜索暂时失败，请稍后重试。');
    } finally {
      if (requestRef.current === requestId) {
        setLoading(false);
      }
    }
  }

  async function runSearch(term: string) {
    const keyword = term.trim();
    if (!keyword) {
      return;
    }

    saveRecentSearch(keyword);
    setRecent(getRecentSearches());
    setQuery(keyword);
    setSubmitted(keyword);
    await loadSearch(keyword, 1);
  }

  if (!open) {
    return null;
  }

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleResults = results;

  return (
    <div className="search-overlay" role="dialog" aria-modal="true" aria-label="搜索">
      <header className="search-overlay__bar">
        <button type="button" className="search-overlay__back" onClick={onClose} aria-label="关闭搜索">
          <Icon name="back" size={20} />
        </button>
        <form
          className="search-overlay__form"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch(query);
          }}
        >
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            className="search-overlay__input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜源码、服务端、教程"
            aria-label="搜索货源"
            enterKeyHint="search"
          />
          {query ? (
            <button
              type="button"
              className="search-overlay__clear"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="清空搜索词"
            >
              <Icon name="close" size={16} />
            </button>
          ) : null}
        </form>
        <button type="button" className="search-overlay__submit" onClick={() => void runSearch(query)}>
          搜索
        </button>
      </header>

      <div ref={bodyRef} className="search-overlay__body">
        {!submitted ? (
          <section className="search-overlay__recent" aria-labelledby="search-recent-title">
            <h2 id="search-recent-title">最近搜索</h2>
            {recent.length > 0 ? (
              <div className="search-overlay__chips">
                {recent.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className="search-overlay__chip"
                    onClick={() => void runSearch(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            ) : (
              <p className="search-overlay__hint">输入关键词，搜源码、服务端、建站方案或教程。</p>
            )}
          </section>
        ) : null}

        {loading ? (
          <div className="search-overlay__grid search-overlay__grid--loading" aria-label="正在搜索" role="status">
            {Array.from({ length: 6 }).map((_, index) => (
              <div className="search-overlay__skeleton" key={index} aria-hidden="true">
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : null}

        {error ? (
          <div className="search-overlay__empty" role="alert">
            <p>{error}</p>
            <button type="button" onClick={() => void runSearch(submitted)}>重试</button>
          </div>
        ) : null}

        {!loading && !error && submitted && visibleResults.length === 0 ? (
          <div className="search-overlay__empty">
            <p>没有找到匹配的货源。换个关键词，或清空后看最近搜索。</p>
            <button type="button" onClick={() => { setQuery(''); setSubmitted(''); setResults([]); }}>重新搜索</button>
          </div>
        ) : null}

        {!loading && !error && visibleResults.length > 0 ? (
          <>
            <p className="search-overlay__meta">找到 {total} 个结果</p>
            <div
              className="search-overlay__grid"
              style={{ '--overlay-columns': grid.columns } as CSSProperties}
            >
              {visibleResults.map((resource) => (
                <ResourceCard
                  key={resource.id}
                  resource={resource}
                  variant="market"
                  onNavigate={onClose}
                />
              ))}
            </div>
            <PagePager
              page={currentPage}
              pageCount={pageCount}
              onPageChange={(nextPage: number) => {
                if (!submitted) return;
                void loadSearch(submitted, nextPage);
                window.requestAnimationFrame(() => {
                  bodyRef.current?.scrollTo?.({ top: 0 });
                });
              }}
              ariaLabel="搜索结果分页"
            />
          </>
        ) : null}
      </div>
    </div>
  );
}
