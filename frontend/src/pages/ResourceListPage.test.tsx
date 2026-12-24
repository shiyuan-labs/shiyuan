import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchResources } from '../entities/resource/api';
import type { ResourceListPayload } from '../entities/resource/types';
import ResourceListPage from './ResourceListPage';

vi.mock('../entities/resource/api', () => ({
  fetchResources: vi.fn(),
}));

const mockedFetchResources = vi.mocked(fetchResources);

function resources(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    slug: `demo-${index + 1}`,
    title: `演示资源 ${index + 1}`,
    price: 99 + index,
  }));
}

function renderResourceList(path = '/resources') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ResourceListPage />
    </MemoryRouter>,
  );
}

describe('ResourceListPage', () => {
  beforeEach(() => {
    mockedFetchResources.mockReset();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
  });

  afterEach(cleanup);

  it('renders the first page, filters by category and fetches the next page', async () => {
    const user = userEvent.setup();
    mockedFetchResources.mockImplementation((params = {}) => {
      const size = params.pageSize ?? 20;
      const page = params.page ?? 1;
      return Promise.resolve({
        items: resources(8).slice((page - 1) * size, page * size),
        page,
        total: 8,
        pageSize: size,
      });
    });

    renderResourceList('/resources?category=web');

    expect(screen.getByRole('heading', { name: '资源商城' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /演示资源 1/ })).toHaveAttribute('href', '/resources/demo-1');
    expect(screen.getByText(/当前分类：网站源码/)).toBeInTheDocument();
    let resourceList = screen.getByRole('list', { name: '资源列表' });
    expect(within(resourceList).getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByText('1 / 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '下一页' }));

    resourceList = screen.getByRole('list', { name: '资源列表' });
    expect(within(resourceList).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    expect(mockedFetchResources).toHaveBeenCalledTimes(2);
    expect(mockedFetchResources).toHaveBeenLastCalledWith(
      expect.objectContaining({ category: 'web', page: 2 }),
    );
  });

  it('uses real backend category slugs for resource filters', async () => {
    mockedFetchResources.mockResolvedValueOnce({ items: [], page: 1, total: 0, pageSize: 20 });

    renderResourceList();

    expect(await screen.findByRole('button', { name: '手游资源' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '端游资源' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '网站源码' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '搭建教程' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'UI 模板' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '插件工具' })).not.toBeInTheDocument();
  });

  it('clears stale resources while loading a newly selected category', async () => {
    const user = userEvent.setup();
    let resolveWebCategory: (payload: ResourceListPayload) => void = () => undefined;

    mockedFetchResources
      .mockResolvedValueOnce({ items: resources(1), page: 1, total: 1, pageSize: 20 })
      .mockImplementationOnce(
        () => new Promise((resolve) => {
          resolveWebCategory = resolve;
        }),
      );

    renderResourceList();

    expect(await screen.findByRole('link', { name: /演示资源 1/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '网站源码' }));

    expect(screen.getByText('资源加载中...')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /演示资源 1/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '资源列表' })).not.toBeInTheDocument();

    resolveWebCategory({ items: resources(1), page: 1, total: 1, pageSize: 20 });

    expect(await screen.findByRole('link', { name: /演示资源 1/ })).toBeInTheDocument();
    await waitFor(() => {
      expect(mockedFetchResources).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'web', page: 1 }));
    });
  });

  it('renders an empty state when the normalized resource API payload has no items', async () => {
    mockedFetchResources.mockResolvedValueOnce({ items: [], total: 0 });

    renderResourceList();

    expect(await screen.findByText('暂无符合条件的资源')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '资源列表' })).not.toBeInTheDocument();
  });

  it('renders resources from the normalized resource API payload', async () => {
    mockedFetchResources.mockResolvedValueOnce({
      items: [{ id: 9, slug: 'bare-array-resource', title: '裸数组资源', price: 59 }],
      total: 1,
    });

    renderResourceList();

    expect(await screen.findByRole('link', { name: /裸数组资源/ })).toHaveAttribute(
      'href',
      '/resources/bare-array-resource',
    );
  });
});
