import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchArticleDetail } from '../entities/content/articleApi';
import type { ArticleDetail } from '../entities/content/articleApi';
import ArticleDetailPage from './ArticleDetailPage';

vi.mock('../entities/content/articleApi', () => ({
  fetchArticleDetail: vi.fn(),
}));

const mockedFetchArticleDetail = vi.mocked(fetchArticleDetail);

function renderArticleDetail(initialPath = '/articles/pinned-guide') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/articles/:slug" element={<ArticleDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const detail: ArticleDetail = {
  id: 1,
  title: '置顶指南',
  slug: 'pinned-guide',
  excerpt: '帮助新用户快速理解资源交易。',
  coverImage: 'https://example.com/guide.png',
  type: 'Guide',
  isPinned: true,
  createdAt: '2026-05-20T10:00:00Z',
  content: '这是一篇面向用户的指南正文。',
};

describe('ArticleDetailPage', () => {
  beforeEach(() => {
    mockedFetchArticleDetail.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders article detail by slug', async () => {
    mockedFetchArticleDetail.mockResolvedValueOnce(detail);

    renderArticleDetail();

    expect(await screen.findByRole('heading', { name: '置顶指南' })).toBeInTheDocument();
    expect(screen.getByText('指南')).toBeInTheDocument();
    expect(screen.getByText('这是一篇面向用户的指南正文。')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '返回文章列表' })).toHaveAttribute('href', '/articles');
    await waitFor(() => expect(mockedFetchArticleDetail).toHaveBeenCalledWith('pinned-guide'));
  });

  it('shows an error state when detail loading fails', async () => {
    mockedFetchArticleDetail.mockRejectedValueOnce(new Error('not found'));

    renderArticleDetail('/articles/missing');

    expect(await screen.findByRole('alert')).toHaveTextContent('文章详情加载失败，请稍后重试');
  });

  it('clears stale detail while loading after slug navigation changes', async () => {
    function NavigationHarness() {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => navigate('/articles/second-guide')}>
            打开第二篇
          </button>
          <Routes>
            <Route path="/articles/:slug" element={<ArticleDetailPage />} />
          </Routes>
        </>
      );
    }

    let resolveSecond: (value: ArticleDetail) => void = () => undefined;
    mockedFetchArticleDetail
      .mockResolvedValueOnce(detail)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );

    render(
      <MemoryRouter initialEntries={['/articles/pinned-guide']}>
        <NavigationHarness />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: '置顶指南' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '打开第二篇' }));

    expect(screen.getByText('文章加载中...')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '置顶指南' })).not.toBeInTheDocument();
    expect(screen.queryByText('这是一篇面向用户的指南正文。')).not.toBeInTheDocument();

    resolveSecond({ ...detail, id: 2, slug: 'second-guide', title: '第二篇指南', content: '第二篇正文。' });

    expect(await screen.findByRole('heading', { name: '第二篇指南' })).toBeInTheDocument();
    expect(screen.getByText('第二篇正文。')).toBeInTheDocument();
    await waitFor(() => expect(mockedFetchArticleDetail).toHaveBeenLastCalledWith('second-guide'));
  });
});
