import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchResources } from '../entities/resource/api';
import { getRecentSearches } from '../features/search/searchStorage';
import SearchPage from './SearchPage';

vi.mock('../entities/resource/api', () => ({
  fetchResources: vi.fn(),
}));

const mockedFetchResources = vi.mocked(fetchResources);

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="current location">{`${location.pathname}${location.search}`}</output>;
}

function NavigateProbe() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate('/search?q=%E4%BC%9A%E5%91%98')}>
      navigate to member
    </button>
  );
}

function renderSearchPage(initialEntry = '/search', withNavigateProbe = false) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <SearchPage />
      <LocationProbe />
      {withNavigateProbe ? <NavigateProbe /> : null}
    </MemoryRouter>,
  );
}

describe('SearchPage', () => {
  beforeEach(() => {
    mockedFetchResources.mockReset();
    mockedFetchResources.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('shows recent searches when keyword is empty', () => {
    window.localStorage.setItem('shiyuan_user_recent_searches', JSON.stringify(['源码']));

    renderSearchPage('/search');

    expect(screen.getByRole('heading', { name: '搜索' })).toBeInTheDocument();
    expect(screen.getByText('最近搜索')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '源码' })).toBeInTheDocument();
    expect(mockedFetchResources).not.toHaveBeenCalled();
  });

  it('hydrates search input from direct URL keyword', () => {
    renderSearchPage('/search?q=%E4%BC%9A%E5%91%98');

    expect(screen.getByRole('searchbox', { name: '搜索关键词' })).toHaveValue('会员');
  });

  it('syncs search input when URL keyword changes through navigation', async () => {
    const user = userEvent.setup();
    renderSearchPage('/search?q=%E6%BA%90%E7%A0%81', true);

    expect(screen.getByRole('searchbox', { name: '搜索关键词' })).toHaveValue('源码');

    await user.click(screen.getByRole('button', { name: 'navigate to member' }));

    expect(screen.getByRole('searchbox', { name: '搜索关键词' })).toHaveValue('会员');
  });

  it('shows loading and hides stale results while URL keyword search is pending', async () => {
    const user = userEvent.setup();
    let resolveSecondSearch: (value: { items: never[]; total: number; page: number; pageSize: number }) => void = () => undefined;
    mockedFetchResources
      .mockResolvedValueOnce({
        items: [{ id: 1, slug: 'source-resource', title: '源码资源', price: 99 }],
        total: 1,
        page: 1,
        pageSize: 20,
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecondSearch = resolve;
          }),
      );

    renderSearchPage('/search?q=%E6%BA%90%E7%A0%81', true);

    expect(await screen.findByRole('link', { name: /源码资源/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'navigate to member' }));

    expect(screen.getByText('资源搜索中...')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /源码资源/ })).not.toBeInTheDocument();
    expect(screen.queryByText('暂无匹配资源')).not.toBeInTheDocument();

    resolveSecondSearch({ items: [], total: 0, page: 1, pageSize: 20 });
    expect(await screen.findByText('暂无匹配资源')).toBeInTheDocument();
  });

  it('updates URL search params and stores recent keyword after submit', async () => {
    const user = userEvent.setup();
    renderSearchPage('/search');

    await user.type(screen.getByRole('searchbox', { name: '搜索关键词' }), '会员');
    await user.click(screen.getByRole('button', { name: '搜索' }));

    await waitFor(() => {
      expect(screen.getByLabelText('current location')).toHaveTextContent('/search?q=%E4%BC%9A%E5%91%98');
    });
    await waitFor(() => {
      expect(mockedFetchResources).toHaveBeenCalledWith(expect.objectContaining({ keyword: '会员', page: 1, sort: 'relevance' }));
    });
    expect(getRecentSearches()).toContain('会员');
  });

  it('does not store recent search for blank submission', async () => {
    const user = userEvent.setup();
    renderSearchPage('/search');

    await user.type(screen.getByRole('searchbox', { name: '搜索关键词' }), '   ');
    await user.click(screen.getByRole('button', { name: '搜索' }));

    expect(getRecentSearches()).toEqual([]);
    expect(screen.getByLabelText('current location')).toHaveTextContent('/search');
    expect(mockedFetchResources).not.toHaveBeenCalled();
  });

  it('updates URL search params when recent search chip is clicked', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem('shiyuan_user_recent_searches', JSON.stringify(['源码']));
    renderSearchPage('/search');

    await user.click(screen.getByRole('button', { name: '源码' }));

    await waitFor(() => {
      expect(screen.getByLabelText('current location')).toHaveTextContent('/search?q=%E6%BA%90%E7%A0%81');
    });
    expect(mockedFetchResources).toHaveBeenCalledWith(expect.objectContaining({ keyword: '源码', page: 1, sort: 'relevance' }));
  });

  it('renders resource results first and secondary discovery panels after keyword submit', async () => {
    const user = userEvent.setup();
    mockedFetchResources.mockResolvedValueOnce({
      items: [{ id: 1, slug: 'vip-resource', title: '会员资源', price: 99 }],
      total: 1,
      page: 1,
      pageSize: 20,
    });

    renderSearchPage('/search');

    await user.type(screen.getByRole('searchbox', { name: '搜索关键词' }), '会员');
    await user.click(screen.getByRole('button', { name: '搜索' }));

    const resourceResults = await screen.findByRole('list', { name: '资源搜索结果' });
    expect(within(resourceResults).getByRole('link', { name: /会员资源/ })).toHaveAttribute('href', '/resources/vip-resource');
    expect(screen.getByText('共找到 1 个资源结果')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '专题探索' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '组合包推荐' })).toBeInTheDocument();
  });

  it('applies price and inventory filters through the URL', async () => {
    const user = userEvent.setup();
    mockedFetchResources.mockResolvedValue({
      items: [{ id: 1, slug: 'filtered-resource', title: '筛选资源', price: 88 }],
      total: 1,
      page: 1,
      pageSize: 20,
    });

    renderSearchPage('/search?q=%E6%BA%90%E7%A0%81');

    await screen.findByRole('list', { name: '资源搜索结果' });
    await user.click(screen.getByRole('button', { name: '50–100' }));
    await user.click(screen.getByRole('button', { name: '有库存' }));

    await waitFor(() => {
      expect(screen.getByLabelText('current location')).toHaveTextContent('minPrice=50');
    });
    await waitFor(() => {
      expect(mockedFetchResources).toHaveBeenLastCalledWith(expect.objectContaining({ minPrice: 50, maxPrice: 100, inStock: true }));
    });
  });

  it('filters resources by an exact tag from the URL', async () => {
    mockedFetchResources.mockResolvedValueOnce({
      items: [{ id: 1, slug: 'pc-resource', title: '端游服务端', price: 199, tags: ['端游'] }],
      total: 1,
      page: 1,
      pageSize: 20,
    });

    renderSearchPage('/search?tag=%E7%AB%AF%E6%B8%B8');

    expect(await screen.findByRole('heading', { name: '标签：端游' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /端游服务端/ })).toBeInTheDocument();
    expect(mockedFetchResources).toHaveBeenCalledWith(expect.objectContaining({ tag: '端游', page: 1 }));
    expect(mockedFetchResources).toHaveBeenCalledWith(expect.not.objectContaining({ keyword: expect.anything() }));
  });

  it('recommends popular resources when a search has no results', async () => {
    mockedFetchResources.mockImplementation((params = {}) => Promise.resolve(params.sort === 'popular'
      ? { items: [{ id: 9, slug: 'hot-resource', title: '热门资源', price: 66 }], total: 1, page: 1, pageSize: 4 }
      : { items: [], total: 0, page: 1, pageSize: 20 }));

    renderSearchPage('/search?q=%E4%B8%8D%E5%AD%98%E5%9C%A8');

    expect(await screen.findByText('可以调整价格或会员筛选，也可以看看这些热门资源。')).toBeInTheDocument();
    const fallback = await screen.findByRole('list', { name: '热门资源推荐' });
    expect(within(fallback).getByRole('link', { name: /热门资源/ })).toHaveAttribute('href', '/resources/hot-resource');
  });

  it('paginates search results with server-side requests', async () => {
    const user = userEvent.setup();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
    const allResults = Array.from({ length: 8 }, (_, index) => ({
      id: index + 1,
      slug: `result-${index + 1}`,
      title: `搜索结果 ${index + 1}`,
      price: 99,
    }));
    mockedFetchResources.mockImplementation((params = {}) => {
      const size = params.pageSize ?? 20;
      const page = params.page ?? 1;
      return Promise.resolve({
        items: allResults.slice((page - 1) * size, page * size),
        total: 8,
        page,
        pageSize: size,
      });
    });

    renderSearchPage('/search?q=%E6%BA%90%E7%A0%81');

    const results = await screen.findByRole('list', { name: '资源搜索结果' });
    expect(within(results).getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByText('1 / 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '下一页' }));

    const secondPage = screen.getByRole('list', { name: '资源搜索结果' });
    expect(within(secondPage).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    expect(mockedFetchResources).toHaveBeenCalledTimes(2);
    expect(mockedFetchResources).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(screen.getByLabelText('current location')).toHaveTextContent('/search?q=%E6%BA%90%E7%A0%81&page=2');
  });
});
