import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchUserOrders } from '../entities/order/api';
import type { UserOrder } from '../entities/order/types';
import { fetchResourcesBySlugs } from '../entities/resource/api';
import type { Resource } from '../entities/resource/types';
import { saveUserSession } from '../features/auth/authStore';
import LibraryPage from './LibraryPage';

vi.mock('../entities/order/api', () => ({
  fetchUserOrders: vi.fn(),
}));

vi.mock('../entities/resource/api', () => ({
  fetchResourcesBySlugs: vi.fn(),
}));

const mockedFetchUserOrders = vi.mocked(fetchUserOrders);
const mockedFetchResourcesBySlugs = vi.mocked(fetchResourcesBySlugs);

const resources: Resource[] = [
  {
    id: 1,
    slug: 'mobile-owned',
    title: '已购手游资源',
    price: 199,
    category: { id: 1, name: '手游资源', slug: 'mobile' },
  },
  {
    id: 2,
    slug: 'web-bundle-item',
    title: '组合包网站源码',
    price: 99,
    category: { id: 3, name: '网站源码', slug: 'web' },
  },
  {
    id: 3,
    slug: 'guide-bundle-item',
    title: '组合包搭建教程',
    price: 59,
    category: { id: 4, name: '搭建教程', slug: 'guide' },
  },
];

const orders: UserOrder[] = [
  {
    orderNo: 'R-OWNED',
    title: '已购手游资源',
    amount: 199,
    status: 'Paid',
    type: 'Resource',
    resourceSlugs: ['mobile-owned'],
  },
  {
    orderNo: 'B-BUNDLE',
    title: '建站组合包',
    amount: 128,
    status: 'Paid',
    type: 'Resource',
    resourceSlugs: ['web-bundle-item', 'guide-bundle-item'],
  },
];

function renderLibrary() {
  saveUserSession({ token: 'test-token', user: { id: 1, role: 'User', name: '测试用户' } });
  return render(
    <MemoryRouter initialEntries={['/library']}>
      <LibraryPage />
    </MemoryRouter>,
  );
}

describe('LibraryPage', () => {
  beforeEach(() => {
    mockedFetchUserOrders.mockReset();
    mockedFetchResourcesBySlugs.mockReset();
    mockedFetchUserOrders.mockResolvedValue(orders);
    mockedFetchResourcesBySlugs.mockResolvedValue(resources);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('searches purchased resources and bundles by title or order number', async () => {
    const user = userEvent.setup();
    renderLibrary();

    await screen.findByText('建站组合包');
    const search = screen.getByLabelText('搜索已购资源');

    await user.type(search, '建站');
    expect(await screen.findByText('建站组合包')).toBeInTheDocument();
    expect(screen.queryAllByText('已购手游资源')).toHaveLength(0);

    await user.clear(search);
    await user.type(search, 'R-OWNED');
    expect((await screen.findAllByText('已购手游资源')).length).toBeGreaterThan(0);
    expect(screen.queryByText('建站组合包')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '清空已购搜索' }));
    expect(await screen.findByText('建站组合包')).toBeInTheDocument();
    expect((await screen.findAllByText('已购手游资源')).length).toBeGreaterThan(0);
  });

  it('groups purchased resources and bundles in the left rail', async () => {
    const user = userEvent.setup();
    renderLibrary();

    expect(await screen.findByRole('heading', { name: '已购' })).toBeInTheDocument();
    expect((await screen.findAllByText('已购手游资源')).length).toBeGreaterThan(0);
    expect(await screen.findByText('建站组合包')).toBeInTheDocument();

    const rail = screen.getByRole('complementary', { name: '已购分类' });
    expect(within(rail).getByRole('button', { name: /全部资源/ })).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: /组合包资源/ })).toBeInTheDocument();

    await user.click(within(rail).getByRole('button', { name: /手游资源/ }));
    expect((await screen.findAllByText('已购手游资源')).length).toBeGreaterThan(0);
    expect(screen.queryByText('建站组合包')).not.toBeInTheDocument();

    await user.click(within(rail).getByRole('button', { name: /组合包资源/ }));
    expect(await screen.findByText('建站组合包')).toBeInTheDocument();
    expect(screen.queryAllByText('已购手游资源')).toHaveLength(0);
  });
});
