import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchArticles } from '../entities/content/articleApi';
import type { ArticleListItem } from '../entities/content/articleApi';
import ArticlesPage from './ArticlesPage';

vi.mock('../entities/content/articleApi', () => ({
  fetchArticles: vi.fn(),
  normalizeArticleType: (type?: string | null) => (type === 'Guide' || type === 'Announcement' ? type : undefined),
}));

const mockedFetchArticles = vi.mocked(fetchArticles);

function renderArticles(initialPath = '/articles') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/articles" element={<ArticlesPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const articles: ArticleListItem[] = [
  {
    id: 1,
    title: '置顶指南',
    slug: 'pinned-guide',
    excerpt: '帮助新用户快速理解资源交易。',
    coverImage: 'https://example.com/guide.png',
    type: 'Guide',
    isPinned: true,
    createdAt: '2026-05-20T10:00:00Z',
  },
  {
    id: 2,
    title: '普通公告',
    slug: 'normal announcement/2026',
    excerpt: '平台维护公告。',
    type: 'Announcement',
    isPinned: false,
    createdAt: '2026-05-19T10:00:00Z',
  },
];

describe('ArticlesPage', () => {
  beforeEach(() => {
    mockedFetchArticles.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders pinned and guide articles in a semantic list with detail links', async () => {
    mockedFetchArticles.mockResolvedValueOnce(articles);

    renderArticles('/articles?type=Guide');

    expect(screen.getByRole('heading', { name: '教程资讯' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: '文章列表' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('置顶')).toBeInTheDocument();
    expect(within(list).getByText('指南')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: /置顶指南/ })).toHaveAttribute('href', '/articles/pinned-guide');
    expect(within(list).getByRole('link', { name: /普通公告/ })).toHaveAttribute(
      'href',
      '/articles/normal%20announcement%2F2026',
    );
    expect(mockedFetchArticles).toHaveBeenCalledWith({ type: 'Guide' });
  });

  it('whitelists unsupported type query values before requesting', async () => {
    mockedFetchArticles.mockResolvedValueOnce([]);

    renderArticles('/articles?type=Admin');

    await screen.findByText('暂无文章');
    expect(mockedFetchArticles).toHaveBeenCalledWith({ type: undefined });
  });

  it('shows initial loading before the first article request resolves', () => {
    mockedFetchArticles.mockImplementationOnce(() => new Promise(() => undefined));

    renderArticles('/articles');

    expect(screen.getByText('文章加载中...')).toBeInTheDocument();
    expect(screen.queryByText('暂无文章')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '文章列表' })).not.toBeInTheDocument();
  });

  it('clears stale articles while loading a newly selected type filter', async () => {
    const user = userEvent.setup();
    let resolveAnnouncement: (value: ArticleListItem[]) => void = () => undefined;

    mockedFetchArticles
      .mockResolvedValueOnce([articles[0]])
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveAnnouncement = resolve;
          }),
      );

    renderArticles('/articles');

    expect(await screen.findByRole('link', { name: /置顶指南/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '公告' }));

    expect(screen.getByText('文章加载中...')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /置顶指南/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '文章列表' })).not.toBeInTheDocument();

    resolveAnnouncement([articles[1]]);

    expect(await screen.findByRole('link', { name: /普通公告/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /置顶指南/ })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(mockedFetchArticles).toHaveBeenLastCalledWith({ type: 'Announcement' });
    });
  });

  it('shows a visible error state when article loading fails', async () => {
    mockedFetchArticles.mockRejectedValueOnce(new Error('network'));

    renderArticles();

    expect(await screen.findByRole('alert')).toHaveTextContent('文章加载失败，请稍后重试');
  });

  it('clears stale articles while loading after URL type navigation changes', async () => {
    function NavigationHarness() {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => navigate('/articles?type=Announcement')}>
            导航到公告
          </button>
          <Routes>
            <Route path="/articles" element={<ArticlesPage />} />
          </Routes>
        </>
      );
    }

    let resolveAnnouncement: (value: ArticleListItem[]) => void = () => undefined;
    mockedFetchArticles
      .mockResolvedValueOnce([articles[0]])
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveAnnouncement = resolve;
          }),
      );

    render(
      <MemoryRouter initialEntries={['/articles?type=Guide']}>
        <NavigationHarness />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('link', { name: /置顶指南/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '导航到公告' }));

    expect(screen.getByText('文章加载中...')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /置顶指南/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '文章列表' })).not.toBeInTheDocument();

    resolveAnnouncement([articles[1]]);

    expect(await screen.findByRole('link', { name: /普通公告/ })).toBeInTheDocument();
    await waitFor(() => {
      expect(mockedFetchArticles).toHaveBeenLastCalledWith({ type: 'Announcement' });
    });
  });
});

function DetailProbe() {
  return <h2>文章详情页</h2>;
}

function RouteSwitchHarness() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate('/articles/new-slug')}>
        打开详情
      </button>
      <ArticlesPage />
    </>
  );
}

describe('article routes', () => {
  afterEach(() => cleanup());

  it('supports /articles/:slug detail route from article links', async () => {
    mockedFetchArticles.mockReset();
    mockedFetchArticles.mockResolvedValueOnce([articles[0]]);

    render(
      <MemoryRouter initialEntries={['/articles']}>
        <Routes>
          <Route path="/articles" element={<RouteSwitchHarness />} />
          <Route path="/articles/:slug" element={<DetailProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    await userEvent.click(await screen.findByRole('link', { name: /置顶指南/ }));

    expect(await screen.findByRole('heading', { name: '文章详情页' })).toBeInTheDocument();
  });
});
