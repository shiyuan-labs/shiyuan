import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from './HomePage';
import * as homeApi from '../entities/home/api';
import * as resourceApi from '../entities/resource/api';

vi.mock('../entities/home/api', () => ({
  fetchHome: vi.fn(),
}));

vi.mock('../entities/resource/api', () => ({
  fetchResources: vi.fn(),
}));

const mockFetchHome = vi.mocked(homeApi.fetchHome);
const mockFetchResources = vi.mocked(resourceApi.fetchResources);

const categories = [
  { id: 1, name: '手游资源', slug: 'mobile' },
  { id: 2, name: '端游资源', slug: 'pc' },
  { id: 3, name: '网站源码', slug: 'web' },
  { id: 4, name: '搭建教程', slug: 'guide' },
];

function resources(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    slug: `resource-${index + 1}`,
    title: `资源标题 ${index + 1}`,
    price: 100 + index,
    sales: index,
    inventoryAvailable: 10,
  }));
}

describe('HomePage', () => {
  beforeEach(() => {
    mockFetchHome.mockResolvedValue({
      categories,
      stats: { resources: 20, categories: 4, articles: 2, members: 2 },
    });
    mockFetchResources.mockImplementation((params = {}) => {
      const size = params.pageSize ?? 20;
      const page = params.page ?? 1;
      return Promise.resolve({
        items: resources(20).slice((page - 1) * size, page * size),
        total: 20,
        page,
        pageSize: size,
      });
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
  });

  it('renders six resource cards on the first page and shows pagination', async () => {
    const { container } = render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('.home-feed .resource-card')).toHaveLength(6);
    });

    expect(screen.getByRole('button', { name: '全部资源' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下一页' })).toBeInTheDocument();
  });

  it('keeps featured resources visible in the latest feed', async () => {
    mockFetchHome.mockResolvedValue({
      categories,
      stats: { resources: 1, categories: 4, articles: 0, members: 1 },
      featuredResources: [
        { id: 1, slug: 'resource-1', title: '资源标题 1', price: 100, tags: ['端游'] },
      ],
    });

    render(<MemoryRouter><HomePage /></MemoryRouter>);

    await waitFor(() => expect(mockFetchResources).toHaveBeenCalled());
    const lastParams = mockFetchResources.mock.calls[mockFetchResources.mock.calls.length - 1][0];
    expect(lastParams).not.toHaveProperty('excludeIds');
  });

  it('shows resource tags directly below search and before categories', async () => {
    mockFetchHome.mockResolvedValue({
      categories,
      stats: { resources: 20, categories: 4, articles: 2, members: 2 },
      featuredResources: [
        { id: 1, slug: 'resource-1', title: '资源标题 1', price: 100, tags: ['端游', '商城'] },
      ],
    });

    const { container } = render(<MemoryRouter><HomePage /></MemoryRouter>);

    expect(await screen.findByRole('button', { name: '端游' })).toBeInTheDocument();
    expect(screen.getByText('快捷搜索')).toBeInTheDocument();
    const tags = container.querySelector('.home-tags');
    const feedHead = container.querySelector('.home-feed-head');
    expect(tags).not.toBeNull();
    expect(feedHead).not.toBeNull();
    expect(tags!.compareDocumentPosition(feedHead!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('selects a category from a dropdown and keeps the 60-resource cap', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><HomePage /></MemoryRouter>);

    const categoryButton = await screen.findByRole('button', { name: '全部资源' });
    await user.click(categoryButton);
    const sheet = await screen.findByRole('dialog', { name: '选择分类' });
    await user.click(within(sheet).getByRole('button', { name: '手游资源' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '手游资源' })).toBeInTheDocument();
    });
    expect(mockFetchResources).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'mobile', maxItems: 60, page: 1 }));
  });

  it('shows the total available count instead of the capped feed count', async () => {
    mockFetchHome.mockResolvedValueOnce({
      categories,
      stats: { resources: 401, categories: 4, articles: 2, members: 2 },
    });
    mockFetchResources.mockResolvedValueOnce({
      items: resources(6),
      total: 6,
      totalAvailable: 398,
      page: 1,
      pageSize: 6,
    });

    render(<MemoryRouter><HomePage /></MemoryRouter>);

    expect(await screen.findByText('401 个在售')).toBeInTheDocument();
    expect(screen.queryByText('6 个在售')).not.toBeInTheDocument();
    expect(screen.queryByText('60 个在售')).not.toBeInTheDocument();
  });

  it('explains the latest-60 feed scope in a tooltip', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><HomePage /></MemoryRouter>);

    await user.click(await screen.findByRole('button', { name: '查看货源范围说明' }));

    expect(screen.getByRole('tooltip')).toHaveTextContent('首页只展示最新上架的 60 个资源');
    expect(screen.getByRole('tooltip')).toHaveTextContent('全部货源');
  });

  it('applies hero copy, logo text and hidden modules from site settings', async () => {
    mockFetchHome.mockResolvedValue({
      categories,
      stats: { resources: 20, categories: 4, articles: 2, members: 2 },
      siteSettings: {
        siteName: '自定义站点',
        logoText: '自定义 Logo',
        heroTitle: '后台配置的主标题',
        heroSubtitle: '后台配置的副标题',
        featuredSectionOrder: 'feed,campaigns,featuredResources',
        hiddenHomeSections: 'search,categories',
      },
    });

    const { container } = render(<MemoryRouter><HomePage /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: '后台配置的主标题' })).toBeInTheDocument();
    expect(screen.getByText('后台配置的副标题')).toBeInTheDocument();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '全部资源' })).not.toBeInTheDocument();
    expect(container.querySelector('.home-footer__name')?.textContent).toContain('自定义站点');
  });

  it('orders the visible home modules from site settings', async () => {
    mockFetchHome.mockResolvedValue({
      categories,
      stats: { resources: 20, categories: 4, articles: 2, members: 2 },
      siteSettings: { featuredSectionOrder: 'campaigns,featuredResources,feed' },
      banners: [
        { id: 1, title: '排序测试横幅', imageUrl: '', linkUrl: '/resources' },
      ],
      campaigns: [
        { id: 1, title: '排序测试活动', slug: 'order-test', summary: '活动说明', landingPath: '/resources' },
      ],
    });

    const { container } = render(<MemoryRouter><HomePage /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: '编辑精选' })).toBeInTheDocument();
    const activities = container.querySelector('.home-activities');
    const carousel = container.querySelector('.home-carousel');
    expect(activities).not.toBeNull();
    expect(carousel).not.toBeNull();
    expect(activities!.compareDocumentPosition(carousel!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('restores the feed page from the URL after returning from a detail page', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/?page=2']}>
        <HomePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockFetchResources).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    });
    expect(await screen.findByText('2 / 4')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '下一页' }));
    expect(await screen.findByText('3 / 4')).toBeInTheDocument();
    expect(mockFetchResources).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 }));
  });

  it('fetches the next page from the server', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('button', { name: '下一页' })).toBeInTheDocument());
    const callsBefore = mockFetchResources.mock.calls.length;
    await user.click(screen.getByRole('button', { name: '下一页' }));

    expect(mockFetchResources.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(await screen.findByText('2 / 4')).toBeInTheDocument();
    expect(mockFetchResources).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(screen.queryByRole('heading', { name: '编辑精选' })).not.toBeInTheDocument();
  });

  it('orders configured banners and bundles together without appending an unfeatured bundle', async () => {
    mockFetchHome.mockResolvedValue({
      categories,
      stats: { resources: 20, categories: 4, articles: 2, members: 2 },
      banners: [
        { id: 1, title: '排序横幅一', subtitle: '第一条', imageUrl: '', linkUrl: '/resources', badge: '推荐', sortOrder: 1 },
        { id: 2, title: '排序横幅三', subtitle: '第三条', imageUrl: '', linkUrl: '/vip', badge: '推荐', sortOrder: 3 },
      ],
      bundles: [
        { id: 99, slug: 'not-configured', title: '不应出现的组合包', price: 1, resourceIds: [1], isFeatured: false },
        { id: 100, slug: 'carousel-bundle', title: '轮播推荐组合包', price: 88, resourceIds: [1, 2], isFeatured: true, carouselSortOrder: 4, includedResourceCount: 2 },
      ],
    });
    render(<MemoryRouter><HomePage /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: '排序横幅一' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '下一张推荐' }));
    expect(await screen.findByRole('heading', { name: '排序横幅三' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '下一张推荐' }));
    expect(await screen.findByRole('heading', { name: '轮播推荐组合包' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '不应出现的组合包' })).not.toBeInTheDocument();
  });

  it('supports touch swipe and mouse drag navigation', async () => {
    mockFetchHome.mockResolvedValue({
      categories,
      stats: { resources: 20, categories: 4, articles: 2, members: 2 },
      banners: [
        { id: 1, title: '滑动推荐一', subtitle: '第一张', imageUrl: '', linkUrl: '/resources', badge: '推荐' },
        { id: 2, title: '滑动推荐二', subtitle: '第二张', imageUrl: '', linkUrl: '/vip', badge: '会员' },
        { id: 3, title: '滑动推荐三', subtitle: '第三张', imageUrl: '', linkUrl: '/resources', badge: '推荐' },
      ],
    });

    const { container } = render(<MemoryRouter><HomePage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: '滑动推荐一' })).toBeInTheDocument();
    const frame = container.querySelector('.home-carousel__frame');
    expect(frame).not.toBeNull();

    fireEvent.pointerDown(frame!, { pointerId: 1, pointerType: 'touch', button: 0, clientX: 240, clientY: 120 });
    fireEvent.pointerMove(frame!, { pointerId: 1, pointerType: 'touch', clientX: 120, clientY: 124 });
    fireEvent.pointerUp(frame!, { pointerId: 1, pointerType: 'touch', clientX: 120, clientY: 124 });
    expect(await screen.findByRole('heading', { name: '滑动推荐二' })).toBeInTheDocument();

    fireEvent.pointerDown(frame!, { pointerId: 2, pointerType: 'mouse', button: 0, clientX: 120, clientY: 120 });
    fireEvent.pointerMove(frame!, { pointerId: 2, pointerType: 'mouse', clientX: 230, clientY: 122 });
    fireEvent.pointerUp(frame!, { pointerId: 2, pointerType: 'mouse', clientX: 230, clientY: 122 });
    expect(await screen.findByRole('heading', { name: '滑动推荐一' })).toBeInTheDocument();
  });

  it('renders the admin banner carousel and active activities', async () => {
    mockFetchHome.mockResolvedValue({
      categories,
      stats: { resources: 20, categories: 4, articles: 2, members: 2 },
      banners: [
        { id: 1, title: '限时推荐', subtitle: '编辑挑选的货源', imageUrl: '', linkUrl: '/resources', linkText: '去看看', badge: '推荐' },
        { id: 2, title: '第二张推荐', subtitle: '第二张说明', imageUrl: '', linkUrl: '/vip', linkText: '查看会员', badge: '会员' },
      ],
      campaigns: [
        { id: 1, title: '三人成团', slug: 'group-buy', summary: '三人成团更划算', landingPath: '/resources', activityType: 'GroupBuy', groupSize: 3, groupPrice: 99, groupExpireHours: 24, endsAt: '2026-12-31T00:00:00Z' },
      ],
    });

    render(<MemoryRouter><HomePage /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: '编辑精选' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '限时推荐' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '正在进行的活动' })).toBeInTheDocument();
    expect(screen.getByText('3 人成团 · 24 小时内有效')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '下一张推荐' }));
    expect(await screen.findByRole('heading', { name: '第二张推荐' })).toBeInTheDocument();
  });

  it('shows an empty state when the category has no resources', async () => {
    mockFetchResources.mockResolvedValue({ items: [], total: 0 });
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('这个分类暂时没有货源。')).toBeInTheDocument();
  });

  it('adapts columns and rows to the viewport', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 960 });

    const { container } = render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(container.querySelectorAll('.home-feed .resource-card')).toHaveLength(12);
    });
    expect(container.querySelector('.home-feed')).toHaveAttribute('data-columns', '4');
    expect(container.querySelector('.home-feed')).toHaveAttribute('data-rows', '3');
  });
});
