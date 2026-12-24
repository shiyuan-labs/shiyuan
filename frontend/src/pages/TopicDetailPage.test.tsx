import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchTopicDetail } from '../entities/content/topicApi';
import type { TopicDetailPayload } from '../entities/content/topicApi';
import TopicDetailPage from './TopicDetailPage';

vi.mock('../entities/content/topicApi', () => ({
  fetchTopicDetail: vi.fn(),
}));

const mockedFetchTopicDetail = vi.mocked(fetchTopicDetail);

function renderTopicDetail(initialPath = '/topics/ai-topic') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/topics/:slug" element={<TopicDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const detail: TopicDetailPayload = {
  topic: {
    id: 1,
    title: 'AI 内容发现专题',
    slug: 'ai-topic',
    summary: '精选 AI 交易资源。',
    content: '这里是专题正文，包含很长很长的说明。',
    coverImage: 'https://example.com/ai.png',
    heroTitle: 'AI 增长专题',
    heroSubtitle: '用资源提升交易效率',
    badge: '热门',
    ctaText: '查看全部 AI 资源',
    ctaLink: '/resources?category=ai',
    resourceIds: [1, 2],
    sortOrder: 1,
    isFeatured: true,
    isActive: true,
    createdAt: '2026-05-21T00:00:00Z',
  },
  resources: [
    { id: 10, slug: 'ai/resource one', title: 'AI 资源包', price: 199, memberPrice: 99, coverUrl: '/ai.png' },
    { id: 11, slug: 'risk/tool', title: '风控工具', price: 299 },
  ],
};

describe('TopicDetailPage', () => {
  beforeEach(() => {
    mockedFetchTopicDetail.mockReset();
  });

  afterEach(() => cleanup());

  it('renders topic hero, body, related resources, and CTA', async () => {
    mockedFetchTopicDetail.mockResolvedValueOnce(detail);

    renderTopicDetail();

    expect(await screen.findByRole('heading', { name: 'AI 增长专题' })).toBeInTheDocument();
    expect(screen.getByText('内容发现')).toBeInTheDocument();
    expect(screen.getByText('用资源提升交易效率')).toBeInTheDocument();
    expect(screen.getByText('这里是专题正文，包含很长很长的说明。')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '查看全部 AI 资源' })).toHaveAttribute('href', '/resources?category=ai');
    expect(screen.getByRole('link', { name: '返回专题列表' })).toHaveAttribute('href', '/topics');

    const list = screen.getByRole('list', { name: '关联资源' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByRole('link', { name: /AI 资源包/ })).toHaveAttribute(
      'href',
      '/resources/ai%2Fresource%20one',
    );
    expect(within(list).getByRole('link', { name: /风控工具/ })).toHaveAttribute('href', '/resources/risk%2Ftool');
    expect(screen.queryByText('后台')).not.toBeInTheDocument();
    await waitFor(() => expect(mockedFetchTopicDetail).toHaveBeenCalledWith('ai-topic'));
  });

  it('renders only allowlisted internal CTA links and adds async decoding to detail covers', async () => {
    mockedFetchTopicDetail.mockResolvedValueOnce(detail);

    renderTopicDetail();

    const cta = await screen.findByRole('link', { name: '查看全部 AI 资源' });
    expect(cta).toHaveAttribute('href', '/resources?category=ai');
    expect(document.querySelector('.topics-page__detail-cover')).toHaveAttribute('decoding', 'async');
  });

  it.each([
    ['javascript URL', 'javascript:alert(1)'],
    ['data URL', 'data:text/html;base64,PHNjcmlwdA=='],
    ['blob URL', 'blob:https://example.com/id'],
    ['protocol-relative external URL', '//evil.example/path'],
    ['https external URL', 'https://evil.example/resources'],
    ['http external URL', 'http://evil.example/resources'],
    ['admin path', '/admin'],
    ['case-insensitive admin path', '/Admin/users'],
    ['hash fragment', '/resources#plans'],
  ])('does not render unsafe CTA link: %s', async (_label, ctaLink) => {
    mockedFetchTopicDetail.mockResolvedValueOnce({
      ...detail,
      topic: { ...detail.topic, ctaText: '危险入口', ctaLink },
    });

    renderTopicDetail();

    expect(await screen.findByRole('heading', { name: 'AI 增长专题' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '危险入口' })).not.toBeInTheDocument();
  });

  it('uses title and summary fallbacks when hero fields are absent', async () => {
    mockedFetchTopicDetail.mockResolvedValueOnce({
      topic: { ...detail.topic, heroTitle: undefined, heroSubtitle: undefined, title: '回退标题', summary: '回退摘要' },
      resources: [],
    });

    renderTopicDetail('/topics/fallback');

    expect(await screen.findByRole('heading', { name: '回退标题' })).toBeInTheDocument();
    expect(screen.getByText('回退摘要')).toBeInTheDocument();
    expect(screen.getByText('暂无关联资源')).toBeInTheDocument();
  });

  it('shows initial loading without stale detail', () => {
    mockedFetchTopicDetail.mockImplementationOnce(() => new Promise(() => undefined));

    renderTopicDetail();

    expect(screen.getByText('专题加载中...')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'AI 增长专题' })).not.toBeInTheDocument();
  });

  it('shows an error state when detail loading fails', async () => {
    mockedFetchTopicDetail.mockRejectedValueOnce(new Error('not found'));

    renderTopicDetail('/topics/missing');

    expect(await screen.findByRole('alert')).toHaveTextContent('专题详情加载失败，请稍后重试');
  });

  it('clears stale topic detail while loading after slug navigation changes', async () => {
    function NavigationHarness() {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => navigate('/topics/second-topic')}>打开第二个专题</button>
          <Routes>
            <Route path="/topics/:slug" element={<TopicDetailPage />} />
          </Routes>
        </>
      );
    }

    let resolveSecond: (value: TopicDetailPayload) => void = () => undefined;
    mockedFetchTopicDetail
      .mockResolvedValueOnce(detail)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );

    render(
      <MemoryRouter initialEntries={['/topics/ai-topic']}>
        <NavigationHarness />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'AI 增长专题' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '打开第二个专题' }));

    expect(screen.getByText('专题加载中...')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'AI 增长专题' })).not.toBeInTheDocument();
    expect(screen.queryByText('这里是专题正文，包含很长很长的说明。')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '关联资源' })).not.toBeInTheDocument();

    resolveSecond({
      topic: { ...detail.topic, id: 2, slug: 'second-topic', heroTitle: '第二个专题', content: '第二个专题正文。' },
      resources: [],
    });

    expect(await screen.findByRole('heading', { name: '第二个专题' })).toBeInTheDocument();
    expect(screen.getByText('第二个专题正文。')).toBeInTheDocument();
    await waitFor(() => expect(mockedFetchTopicDetail).toHaveBeenLastCalledWith('second-topic'));
  });
});
