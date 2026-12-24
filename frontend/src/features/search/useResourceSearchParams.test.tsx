import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useResourceSearchParams } from './useResourceSearchParams';

describe('useResourceSearchParams', () => {
  function createWrapper(initialEntry: string) {
    return ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
    );
  }

  function useResourceSearchParamsWithLocation() {
    const resourceSearchParams = useResourceSearchParams();
    const location = useLocation();

    return { ...resourceSearchParams, search: location.search };
  }

  it('reads category from url query', () => {
    const { result } = renderHook(() => useResourceSearchParams(), {
      wrapper: createWrapper('/resources?category=game'),
    });

    expect(result.current.params.category).toBe('game');
  });

  it('trims keyword and category values from url query', () => {
    const { result } = renderHook(() => useResourceSearchParams(), {
      wrapper: createWrapper('/resources?keyword=%20abc%20&category=%20game%20'),
    });

    expect(result.current.params.keyword).toBe('abc');
    expect(result.current.params.category).toBe('game');
  });

  it('falls back invalid sort and page values from url query', () => {
    const { result } = renderHook(() => useResourceSearchParams(), {
      wrapper: createWrapper('/resources?sort=bad&page=2abc'),
    });

    expect(result.current.params.sort).toBe('latest');
    expect(result.current.params.page).toBe(1);
  });

  it.each(['/resources?page=0', '/resources?page=-1', '/resources?page=1.5'])(
    'falls back page to 1 when url query page is not a positive integer: %s',
    (initialEntry) => {
      const { result } = renderHook(() => useResourceSearchParams(), {
        wrapper: createWrapper(initialEntry),
      });

      expect(result.current.params.page).toBe(1);
    },
  );

  it('reads valid sort and page values from url query', () => {
    const { result } = renderHook(() => useResourceSearchParams(), {
      wrapper: createWrapper('/resources?sort=popular&page=2'),
    });

    expect(result.current.params.sort).toBe('popular');
    expect(result.current.params.page).toBe(2);
  });

  it('reads sales sort from url query', () => {
    const { result } = renderHook(() => useResourceSearchParams(), {
      wrapper: createWrapper('/resources?sort=sales'),
    });

    expect(result.current.params.sort).toBe('sales');
  });

  it('updates url query with trimmed keyword and category, valid sort, and page greater than 1', () => {
    const { result } = renderHook(() => useResourceSearchParamsWithLocation(), {
      wrapper: createWrapper('/resources'),
    });

    act(() => {
      result.current.updateParams({ keyword: ' abc ', category: ' game ', sort: 'popular', page: 2 });
    });

    const searchParams = new URLSearchParams(result.current.search);
    expect(searchParams.get('keyword')).toBe('abc');
    expect(searchParams.get('category')).toBe('game');
    expect(searchParams.get('sort')).toBe('popular');
    expect(searchParams.get('page')).toBe('2');
    expect(result.current.params).toEqual({
      keyword: 'abc',
      category: 'game',
      sort: 'popular',
      page: 2,
    });
  });

  it('keeps sales sort when updating url query', () => {
    const { result } = renderHook(() => useResourceSearchParamsWithLocation(), {
      wrapper: createWrapper('/resources'),
    });

    act(() => {
      result.current.updateParams({ sort: 'sales' });
    });

    const searchParams = new URLSearchParams(result.current.search);
    expect(searchParams.get('sort')).toBe('sales');
    expect(result.current.params.sort).toBe('sales');
  });

  it('removes empty and invalid values when updating url query', () => {
    const { result } = renderHook(() => useResourceSearchParamsWithLocation(), {
      wrapper: createWrapper('/resources?keyword=old&category=old&sort=popular&page=3'),
    });

    act(() => {
      result.current.updateParams({ keyword: ' ', category: null, sort: 'bad', page: '2abc' });
    });

    const searchParams = new URLSearchParams(result.current.search);
    expect(searchParams.has('keyword')).toBe(false);
    expect(searchParams.has('category')).toBe(false);
    expect(searchParams.has('sort')).toBe(false);
    expect(searchParams.has('page')).toBe(false);
    expect(result.current.params).toEqual({
      keyword: undefined,
      category: undefined,
      sort: 'latest',
      page: 1,
    });
  });

  it('removes page from url query when updating page to 1', () => {
    const { result } = renderHook(() => useResourceSearchParamsWithLocation(), {
      wrapper: createWrapper('/resources?page=2'),
    });

    act(() => {
      result.current.updateParams({ page: 1 });
    });

    const searchParams = new URLSearchParams(result.current.search);
    expect(searchParams.has('page')).toBe(false);
    expect(result.current.params.page).toBe(1);
  });
});
