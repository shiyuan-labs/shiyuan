import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ResourceSearchParams, ResourceSort } from '../../entities/resource/types';

const DEFAULT_SORT: ResourceSort = 'latest';
const DEFAULT_PAGE = 1;
const SORT_OPTIONS = ['latest', 'sales', 'views', 'price', 'popular', 'price_asc', 'price_desc', 'relevance'] as const satisfies readonly ResourceSort[];

type ResourceSearchParamUpdates = Partial<{
  keyword: string | null;
  category: string | null;
  sort: ResourceSort | string | null;
  page: number | string | null;
  minPrice: number | string | null;
  maxPrice: number | string | null;
  vipOnly: boolean | string | null;
  inStock: boolean | string | null;
}>;

function readString(searchParams: URLSearchParams, key: 'keyword' | 'category'): string | undefined {
  const value = searchParams.get(key);
  const trimmedValue = value?.trim();
  return trimmedValue || undefined;
}

function readSort(searchParams: URLSearchParams): ResourceSort {
  const sort = searchParams.get('sort');
  return SORT_OPTIONS.includes(sort as ResourceSort) ? (sort as ResourceSort) : DEFAULT_SORT;
}

function parsePage(value: number | string | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : DEFAULT_PAGE;
  }

  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const page = Number(value);
    return Number.isSafeInteger(page) && page > 0 ? page : DEFAULT_PAGE;
  }

  return DEFAULT_PAGE;
}

function readPage(searchParams: URLSearchParams): number {
  return parsePage(searchParams.get('page'));
}

function readPrice(searchParams: URLSearchParams, key: 'minPrice' | 'maxPrice'): number | undefined {
  const raw = searchParams.get(key);
  if (raw === null || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function readFlag(searchParams: URLSearchParams, key: 'vipOnly' | 'inStock'): boolean | undefined {
  return searchParams.get(key) === 'true' ? true : undefined;
}

export function useResourceSearchParams() {
  const [searchParams, setSearchParams] = useSearchParams();

  const params = useMemo<ResourceSearchParams>(() => {
    const next: ResourceSearchParams = {
      keyword: readString(searchParams, 'keyword'),
      category: readString(searchParams, 'category'),
      sort: readSort(searchParams),
      page: readPage(searchParams),
    };
    const minPrice = readPrice(searchParams, 'minPrice');
    const maxPrice = readPrice(searchParams, 'maxPrice');
    const vipOnly = readFlag(searchParams, 'vipOnly');
    const inStock = readFlag(searchParams, 'inStock');
    if (minPrice !== undefined) next.minPrice = minPrice;
    if (maxPrice !== undefined) next.maxPrice = maxPrice;
    if (vipOnly !== undefined) next.vipOnly = vipOnly;
    if (inStock !== undefined) next.inStock = inStock;
    return next;
  }, [searchParams]);

  const updateParams = useCallback(
    (updates: ResourceSearchParamUpdates) => {
      setSearchParams((current) => {
        const next = new URLSearchParams(current);

        Object.entries(updates).forEach(([key, value]) => {
          if (value === undefined || value === null || value === '') {
            next.delete(key);
            return;
          }

          if (key === 'keyword' || key === 'category') {
            const trimmedValue = String(value).trim();

            if (!trimmedValue) {
              next.delete(key);
              return;
            }

            next.set(key, trimmedValue);
            return;
          }

          if (key === 'sort') {
            if (SORT_OPTIONS.includes(value as ResourceSort)) {
              next.set(key, String(value));
            } else {
              next.delete(key);
            }

            return;
          }

          if (key === 'page') {
            const page = parsePage(value as number | string | null | undefined);

            if (page === DEFAULT_PAGE) {
              next.delete(key);
            } else {
              next.set(key, String(page));
            }

            return;
          }

          if (key === 'minPrice' || key === 'maxPrice') {
            const price = Number(value);
            if (Number.isFinite(price) && price >= 0) next.set(key, String(price));
            else next.delete(key);
            return;
          }

          if (key === 'vipOnly' || key === 'inStock') {
            if (value === true || value === 'true') next.set(key, 'true');
            else next.delete(key);
            return;
          }

          next.set(key, String(value));
        });

        return next;
      });
    },
    [setSearchParams],
  );

  return { params, updateParams };
}
