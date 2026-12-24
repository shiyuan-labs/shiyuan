import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBundles, type BundleDto } from '../entities/bundle/api';
import BundlesPage from './BundlesPage';

vi.mock('../entities/bundle/api', () => ({
  fetchBundles: vi.fn(),
}));

const mockedFetchBundles = vi.mocked(fetchBundles);

const bundles: BundleDto[] = [
  {
    id: 1,
    title: '交易入门组合包',
    slug: 'starter/bundle 2026',
    summary: '新手资源集合',
    coverImage: 'https://example.com/starter.png',
    badge: '限时',
    ctaText: '查看详情',
    price: 399,
    memberPrice: 299,
    currentPrice: 299,
    resourceIds: [11, 12, 13],
    sortOrder: 1,
    isFeatured: true,
    isActive: true,
    createdAt: '2026-05-21T00:00:00Z',
    purchased: false,
    savingsAmount: 120,
    includedResourceCount: 3,
  },
  {
    id: 2,
    title: '已购风控组合包',
    slug: 'risk-pack',
    summary: '风控工具集合',
    price: 199,
    currentPrice: 159,
    resourceIds: [21],
    purchased: true,
    savingsAmount: 40,
    includedResourceCount: 1,
  },
];

function renderBundles() {
  return render(
    <MemoryRouter initialEntries={['/bundles']}>
      <Routes>
        <Route path="/bundles" element={<BundlesPage />} />
        <Route path="/bundles/:slug" element={<h2>组合包详情页</h2>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('BundlesPage', () => {
  beforeEach(() => mockedFetchBundles.mockReset());
  afterEach(() => cleanup());

  it('renders discovery hero and bundle cards in semantic list with encoded detail links', async () => {
    mockedFetchBundles.mockResolvedValueOnce(bundles);

    renderBundles();

    expect(screen.getByText('超值套餐')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '组合包' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: '组合包列表' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('限时')).toBeInTheDocument();
    expect(within(list).getByText('Featured')).toBeInTheDocument();
    expect(within(list).getByText('3 个资源')).toBeInTheDocument();
    expect(within(list).getByText('节省 120 星币')).toBeInTheDocument();
    expect(within(list).getByText('套餐价 399 星币')).toBeInTheDocument();
    expect(within(list).queryByText('会员价 299 星币')).not.toBeInTheDocument();
    expect(within(list).getByText('当前价 299 星币')).toBeInTheDocument();
    expect(within(list).getByText('已购买')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: /交易入门组合包/ })).toHaveAttribute(
      'href',
      '/bundles/starter%2Fbundle%202026',
    );
    expect(screen.queryByText('后台')).not.toBeInTheDocument();
    expect(mockedFetchBundles).toHaveBeenCalledWith();
  });

  it('shows loading without stale or empty list', () => {
    mockedFetchBundles.mockImplementationOnce(() => new Promise(() => undefined));

    renderBundles();

    expect(screen.getByText('加载中...')).toBeInTheDocument();
    expect(screen.queryByText('暂无组合包')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '组合包列表' })).not.toBeInTheDocument();
  });

  it('supports clicking encoded bundle link to detail route', async () => {
    mockedFetchBundles.mockResolvedValueOnce([bundles[0]]);

    renderBundles();
    await userEvent.click(await screen.findByRole('link', { name: /交易入门组合包/ }));

    expect(await screen.findByRole('heading', { name: '组合包详情页' })).toBeInTheDocument();
  });

  it('shows an error when bundle loading fails', async () => {
    mockedFetchBundles.mockRejectedValueOnce(new Error('network'));

    renderBundles();

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('加载失败'));
  });

  it('shows the member-deducted remaining price for lifetime VIP bundles', async () => {
    mockedFetchBundles.mockResolvedValueOnce([
      {
        ...bundles[0],
        vipFreeResourceCount: 2,
        chargeableResourceCount: 1,
        remainingPrice: 157.04,
        vipFreeDeductedAmount: 241.96,
      },
    ]);

    renderBundles();

    const list = await screen.findByRole('list', { name: '组合包列表' });
    expect(within(list).getByText('会员抵扣')).toBeInTheDocument();
    expect(within(list).getByText('会员抵扣后')).toBeInTheDocument();
    expect(within(list).getByText('157.04 星币')).toBeInTheDocument();
    expect(within(list).queryByText('当前价 299 星币')).not.toBeInTheDocument();
  });
});
