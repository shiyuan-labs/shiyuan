import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchResources } from '../entities/resource/api';
import { SearchOverlay } from './SearchOverlay';

vi.mock('../entities/resource/api', () => ({
  fetchResources: vi.fn(),
}));

const mockedFetchResources = vi.mocked(fetchResources);

function renderOverlay() {
  return render(
    <MemoryRouter>
      <SearchOverlay open onClose={() => {}} />
    </MemoryRouter>,
  );
}

describe('SearchOverlay', () => {
  beforeEach(() => {
    mockedFetchResources.mockReset();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
    window.localStorage.clear();
  });

  afterEach(cleanup);

  it('paginates a large result set instead of truncating it to 30', async () => {
    const user = userEvent.setup();
    const allResults = Array.from({ length: 8 }, (_, index) => ({
      id: index + 1,
      slug: `overlay-result-${index + 1}`,
      title: `浮层结果 ${index + 1}`,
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

    renderOverlay();

    await user.type(screen.getByLabelText('搜索货源'), '源码');
    await user.click(screen.getByRole('button', { name: '搜索' }));

    // ResourceCard links are the stable markers; the overlay grid is not a semantic list.
    expect(await screen.findByRole('link', { name: /浮层结果 1/ })).toBeInTheDocument();
    expect(screen.getByText('找到 8 个结果')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /浮层结果/ })).toHaveLength(6);

    await user.click(screen.getByRole('button', { name: '下一页' }));

    await waitFor(() => {
      expect(screen.getAllByRole('link', { name: /浮层结果/ })).toHaveLength(2);
    });
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    expect(mockedFetchResources).toHaveBeenCalledTimes(2);
    expect(mockedFetchResources).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
  });
});
