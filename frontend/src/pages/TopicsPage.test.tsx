import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchTopics } from '../entities/content/topicApi';
import type { TopicPage } from '../entities/content/topicApi';
import TopicsPage from './TopicsPage';

vi.mock('../entities/content/topicApi', () => ({
  fetchTopics: vi.fn(),
}));

const mockedFetchTopics = vi.mocked(fetchTopics);

function renderTopics(initialPath = '/topics') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/topics" element={<TopicsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const topics: TopicPage[] = [
  {
    id: 1,
    title: 'AI 内容发现专题',
    slug: 'ai/topic 2026',
    summary: '精选 AI 交易资源。',
    content: '列表不展示正文',
    coverImage: 'https://example.com/ai.png',
    heroTitle: 'AI 增长专题',
    heroSubtitle: '用资源提升交易效率',
    badge: '热门',
    ctaText: '开始探索',
    ctaLink: '/resources?category=ai',
    resourceIds: [1, 2],
    sortOrder: 1,
    isFeatured: true,
    isActive: true,
    createdAt: '2026-05-21T00:00:00Z',
  },
  {
    id: 2,
    title: '风控专题',
    slug: 'risk-control',
    summary: '风控工具集合。',
    isFeatured: false,
    isActive: true,
  },
];

describe('TopicsPage', () => {
  beforeEach(() => {
    mockedFetchTopics.mockReset();
  });

  afterEach(() => cleanup());

  it('renders discovery hero and topic cards in a semantic list with encoded detail links', async () => {
    mockedFetchTopics.mockResolvedValueOnce(topics);

    renderTopics();

    expect(screen.getByText('内容发现')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '专题页' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: '专题列表' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('热门')).toBeInTheDocument();
    expect(within(list).getByText('Featured')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: /AI 内容发现专题/ })).toHaveAttribute(
      'href',
      '/topics/ai%2Ftopic%202026',
    );
    expect(within(list).getByRole('link', { name: /风控专题/ })).toHaveAttribute('href', '/topics/risk-control');
    const cover = list.querySelector('.topics-page__cover');
    expect(cover).toHaveAttribute('loading', 'lazy');
    expect(cover).toHaveAttribute('decoding', 'async');
    expect(screen.queryByText('后台')).not.toBeInTheDocument();
    expect(mockedFetchTopics).toHaveBeenCalledWith();
  });

  it('shows initial loading without stale or empty topic list', () => {
    mockedFetchTopics.mockImplementationOnce(() => new Promise(() => undefined));

    renderTopics();

    expect(screen.getByText('专题加载中...')).toBeInTheDocument();
    expect(screen.queryByText('暂无专题')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '专题列表' })).not.toBeInTheDocument();
  });

  it('shows a visible error state when topic loading fails', async () => {
    mockedFetchTopics.mockRejectedValueOnce(new Error('network'));

    renderTopics();

    expect(await screen.findByRole('alert')).toHaveTextContent('专题加载失败，请稍后重试');
  });

  it('clears stale topics while reloading after URL remounts the list', async () => {
    function NavigationHarness() {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => navigate('/other')}>离开专题</button>
          <button type="button" onClick={() => navigate('/topics')}>返回专题</button>
          <Routes>
            <Route path="/topics" element={<TopicsPage />} />
            <Route path="/other" element={<h2>其他页面</h2>} />
          </Routes>
        </>
      );
    }

    let resolveReload: (value: TopicPage[]) => void = () => undefined;
    mockedFetchTopics
      .mockResolvedValueOnce([topics[0]])
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveReload = resolve;
          }),
      );

    render(
      <MemoryRouter initialEntries={['/topics']}>
        <NavigationHarness />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('link', { name: /AI 内容发现专题/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '离开专题' }));
    expect(await screen.findByRole('heading', { name: '其他页面' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '返回专题' }));

    expect(screen.getByText('专题加载中...')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /AI 内容发现专题/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '专题列表' })).not.toBeInTheDocument();

    resolveReload([topics[1]]);

    expect(await screen.findByRole('link', { name: /风控专题/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /AI 内容发现专题/ })).not.toBeInTheDocument();
    await waitFor(() => expect(mockedFetchTopics).toHaveBeenCalledTimes(2));
  });
});

function DetailProbe() {
  return <h2>专题详情页</h2>;
}

describe('topic routes', () => {
  afterEach(() => cleanup());

  it('supports /topics/:slug detail route from topic links', async () => {
    mockedFetchTopics.mockReset();
    mockedFetchTopics.mockResolvedValueOnce([topics[0]]);

    render(
      <MemoryRouter initialEntries={['/topics']}>
        <Routes>
          <Route path="/topics" element={<TopicsPage />} />
          <Route path="/topics/:slug" element={<DetailProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    await userEvent.click(await screen.findByRole('link', { name: /AI 内容发现专题/ }));

    expect(await screen.findByRole('heading', { name: '专题详情页' })).toBeInTheDocument();
  });
});
