import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchFavoriteBundles, type BundleDto } from '../entities/bundle/api';
import { fetchFavoriteResources } from '../entities/order/api';
import type { FavoriteResource } from '../entities/order/types';
import { saveUserSession } from '../features/auth/authStore';
import FavoritesPage from './FavoritesPage';

vi.mock('../entities/order/api', () => ({
  fetchFavoriteResources: vi.fn(),
}));

vi.mock('../entities/bundle/api', () => ({
  fetchFavoriteBundles: vi.fn(),
}));

const mockedFetchFavoriteResources = vi.mocked(fetchFavoriteResources);
const mockedFetchFavoriteBundles = vi.mocked(fetchFavoriteBundles);

const favorites: FavoriteResource[] = [
  {
    id: 1,
    slug: 'mobile-favorite',
    title: '手游收藏资源',
    price: 199,
    vipFree: true,
    category: { id: 1, name: '手游资源', slug: 'mobile' },
  },
  {
    id: 2,
    slug: 'web-favorite',
    title: '网站源码收藏资源',
    price: 99,
    memberPrice: 49,
    currentPrice: 49,
    category: { id: 3, name: '网站源码', slug: 'web' },
  },
];

function renderFavorites() {
  saveUserSession({ token: 'test-token', user: { id: 1, role: 'User', name: '测试用户' } });
  return render(
    <MemoryRouter initialEntries={['/favorites']}>
      <FavoritesPage />
    </MemoryRouter>,
  );
}

describe('FavoritesPage', () => {
  beforeEach(() => {
    mockedFetchFavoriteResources.mockReset();
    mockedFetchFavoriteBundles.mockReset();
    mockedFetchFavoriteResources.mockResolvedValue(favorites);
    mockedFetchFavoriteBundles.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('renders a standalone favorites page with the collection rail', async () => {
    const user = userEvent.setup();
    renderFavorites();

    expect(await screen.findByRole('heading', { name: '收藏' })).toBeInTheDocument();
    expect((await screen.findAllByText('手游收藏资源')).length).toBeGreaterThan(0);

    const rail = screen.getByRole('complementary', { name: '收藏分类' });
    expect(within(rail).getByRole('button', { name: /全部资源/ })).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: /独立资源/ })).toBeInTheDocument();

    await user.click(within(rail).getByRole('button', { name: /手游资源/ }));

    expect((await screen.findAllByText('手游收藏资源')).length).toBeGreaterThan(0);
    expect(screen.queryByText('网站源码收藏资源')).not.toBeInTheDocument();
  });

  it('shows favorited bundles under the bundle category', async () => {
    const user = userEvent.setup();
    const bundles: BundleDto[] = [
      {
        id: 9,
        title: '收藏组合包',
        slug: 'favorite-bundle',
        summary: '组合包收藏测试',
        price: 499,
        memberPrice: 399,
        currentPrice: 399,
        resourceIds: [1, 2, 3],
        includedResourceCount: 3,
        favorite: true,
      },
    ];
    mockedFetchFavoriteBundles.mockResolvedValueOnce(bundles);
    renderFavorites();

    const rail = await screen.findByRole('complementary', { name: '收藏分类' });
    await user.click(within(rail).getByRole('button', { name: /组合包资源/ }));

    expect(await screen.findByText('收藏组合包')).toBeInTheDocument();
    expect(screen.getByText(/3 个资源 · 当前价 399 星币/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '收藏组合包' })).toHaveAttribute('href', '/bundles/favorite-bundle');
  });
});
