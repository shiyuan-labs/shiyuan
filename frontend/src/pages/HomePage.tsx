import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchHome } from '../entities/home/api';
import type { HomeBanner, HomeBundle, HomeCampaign, HomePayload, HomeResource } from '../entities/home/types';
import { fetchResources } from '../entities/resource/api';
import type { Resource, ResourceCardData } from '../entities/resource/types';
import { formatPriceAsStars } from '../shared/format/stars';
import { BottomSheet } from '../shared/ui/BottomSheet';
import { PagePager } from '../shared/ui/PagePager';
import { useCatalogGrid } from '../shared/hooks/useCatalogGrid';
import { useSwipeNavigation } from '../shared/hooks/useSwipeNavigation';
import { Icon } from '../shared/ui/Icon';
import { ResourceCard } from '../widgets/ResourceCard';
import './HomePage.css';

const FALLBACK_CATEGORIES = [
  { id: 1, name: '手游资源', slug: 'mobile' },
  { id: 2, name: '端游资源', slug: 'pc' },
  { id: 3, name: '网站源码', slug: 'web' },
  { id: 4, name: '搭建教程', slug: 'guide' },
];

const SORTS = [
  { value: 'latest', label: '最新上架' },
  { value: 'sales', label: '销量优先' },
  { value: 'views', label: '浏览最多' },
  { value: 'price', label: '价格从低到高' },
] as const;

type FeedSort = (typeof SORTS)[number]['value'];

const HOME_SORT_VALUES = new Set<FeedSort>(SORTS.map((item) => item.value));

function readHomePage(value: string | null): number {
  if (!value || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

function readHomeSort(value: string | null): FeedSort {
  return HOME_SORT_VALUES.has(value as FeedSort) ? (value as FeedSort) : 'latest';
}

function readHomeCategory(value: string | null): string | undefined {
  return value?.trim() || undefined;
}

type HomeState = {
  categories: Array<{ id: number; name: string; slug: string }>;
  featured: HomeResource[];
  bundles: HomeBundle[];
  banners: HomeBanner[];
  campaigns: HomeCampaign[];
  stats: HomePayload['stats'];
  siteSettings: HomePayload['siteSettings'];
};

const HOME_MODULES = ['featuredResources', 'campaigns', 'feed'] as const;
type HomeModuleKey = (typeof HOME_MODULES)[number];

function parseSectionList(value?: string | null) {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

type CarouselSlide =
  | { kind: 'banner'; id: string; title: string; subtitle?: string; imageUrl?: string; href: string; linkText?: string; badge?: string }
  | { kind: 'bundle'; id: number; title: string; subtitle?: string; imageUrl?: string; href: string; price: number; badge?: string; resourceCount?: number };

type FeedState = {
  items: Resource[];
  total: number;
  totalAvailable: number;
  loading: boolean;
  error: string;
};

const countFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });

function isExternalHref(href: string) {
  return /^https?:\/\//i.test(href);
}

function SlideShell({ href, className, ariaLabel, onClick, children }: { href: string; className: string; ariaLabel: string; onClick?: () => void; children: ReactNode }) {
  return isExternalHref(href)
    ? <a href={href} className={className} aria-label={ariaLabel} target="_blank" rel="noreferrer" onClick={onClick}>{children}</a>
    : <Link to={href} className={className} aria-label={ariaLabel} onClick={onClick}>{children}</Link>;
}

function CarouselSlideCard({ slide }: { slide: CarouselSlide }) {
  const isBundle = slide.kind === 'bundle';
  const badge = isBundle ? (slide.badge || '组合包') : (slide.badge || '推荐');
  const cta = isBundle ? '查看组合包' : (slide.linkText || '查看详情');
  const href = slide.href;

  return (
    <SlideShell
      href={href}
      className={`home-carousel__slide home-carousel__slide--${slide.kind}`}
      ariaLabel={slide.title}
    >
      <div className="home-carousel__copy">
        <span className="home-carousel__badge">{badge}</span>
        <h3 className="home-carousel__title">{slide.title}</h3>
        {slide.subtitle ? <p className="home-carousel__desc">{slide.subtitle}</p> : null}
        {isBundle ? (
          <div className="home-carousel__meta">
            <strong>{formatPriceAsStars(slide.price)}</strong>
            <span>{slide.resourceCount ?? 0} 个资源 · 一次交付</span>
          </div>
        ) : null}
        <span className="home-carousel__cta">{cta}<Icon name="arrow-right" size={16} /></span>
      </div>
      <div className={`home-carousel__media home-carousel__media--${slide.kind}`} aria-hidden="true">
        <div className="home-carousel__placeholder">
          <span>{slide.kind === 'banner' ? '拾源推荐' : badge}</span>
          <strong>{slide.title}</strong>
        </div>
        {slide.imageUrl ? (
          <img
            src={slide.imageUrl}
            alt=""
            loading="lazy"
            onError={(event) => { event.currentTarget.style.display = 'none'; }}
          />
        ) : null}
      </div>
    </SlideShell>
  );
}

function HomeCarousel({ slides }: { slides: CarouselSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setIndex(0);
  }, [slides.length]);

  const go = (delta: number) => setIndex((current) => (current + delta + slides.length) % slides.length);
  const swipe = useSwipeNavigation({
    onPrevious: () => go(-1),
    onNext: () => go(1),
    disabled: slides.length <= 1,
  });

  useEffect(() => {
    if (slides.length <= 1 || paused || swipe.dragging) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % slides.length), 6000);
    return () => window.clearInterval(timer);
  }, [slides.length, paused, swipe.dragging]);

  if (slides.length === 0) return null;
  const activeIndex = Math.min(index, slides.length - 1);
  const slide = slides[activeIndex];

  return (
    <section
      className="home-carousel"
      aria-labelledby="home-carousel-title"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="home-section-head">
        <h2 id="home-carousel-title">编辑精选</h2>
        <p>左右滑动，先看这几个。</p>
      </div>
      <div
        className={`home-carousel__frame${swipe.dragging ? ' home-carousel__frame--dragging' : ''}`}
        {...swipe.handlers}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') go(-1);
          if (event.key === 'ArrowRight') go(1);
        }}
        tabIndex={0}
        aria-label="编辑精选轮播"
      >
        <div className="home-carousel__slide-wrap" key={`${slide.kind}-${slide.id}`}>
          <CarouselSlideCard slide={slide} />
        </div>
      </div>
      <div className="home-carousel__controls">
        <div className="home-carousel__dots" role="tablist" aria-label="选择推荐">
          {slides.map((item, itemIndex) => (
            <button
              type="button"
              key={`${item.kind}-${item.id}`}
              role="tab"
              aria-selected={itemIndex === activeIndex}
              aria-label={`第 ${itemIndex + 1} 张推荐`}
              className={`home-carousel__dot${itemIndex === activeIndex ? ' home-carousel__dot--active' : ''}`}
              onClick={() => setIndex(itemIndex)}
            />
          ))}
        </div>
        {slides.length > 1 ? (
          <div className="home-carousel__nav">
            <button type="button" aria-label="上一张推荐" onClick={() => go(-1)}><Icon name="chevron-left" size={18} /></button>
            <button type="button" aria-label="下一张推荐" onClick={() => go(1)}><Icon name="chevron-right" size={18} /></button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function HomeActivities({ campaigns }: { campaigns: HomeCampaign[] }) {
  if (campaigns.length === 0) return null;

  return (
    <section className="home-activities" aria-labelledby="home-activities-title">
      <div className="home-section-head">
        <h2 id="home-activities-title">正在进行的活动</h2>
        <p>限时活动与拼团，先到先得。</p>
      </div>
      <div className="home-activity-grid">
        {campaigns.slice(0, 4).map((campaign) => {
          const isGroupBuy = campaign.activityType === 'GroupBuy';
          const deadline = campaign.endsAt ? new Date(campaign.endsAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) : '长期有效';
          const activityHref = isGroupBuy ? `/activities/${encodeURIComponent(campaign.slug)}` : (campaign.landingPath || '/');
          return (
            <SlideShell
              key={campaign.id}
              href={activityHref}
              className="home-activity-card"
              ariaLabel={campaign.title}
            >
              <div className="home-activity-card__copy">
                <div className="home-activity-card__top">
                  <span className="home-activity-card__badge">{campaign.badge || (isGroupBuy ? '拼团' : '活动')}</span>
                  <span className="home-activity-card__deadline">截止 {deadline}</span>
                </div>
                <h3>{campaign.title}</h3>
                <p>{campaign.summary || '查看活动详情'}</p>
                {isGroupBuy ? (
                  <div className="home-activity-card__group">
                    <strong>{formatPriceAsStars(campaign.groupPrice ?? 0)}</strong>
                    <span>{campaign.groupSize} 人成团 · {campaign.groupExpireHours ?? 24} 小时内有效</span>
                  </div>
                ) : null}
                {campaign.activityNote ? <small>{campaign.activityNote}</small> : null}
                <span className="home-activity-card__cta">{isGroupBuy ? '去拼团' : '查看活动'}<Icon name="arrow-right" size={15} /></span>
              </div>
              <div className="home-activity-card__media" aria-hidden="true">
                {campaign.coverImage ? <img src={campaign.coverImage} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : null}
                <span>{isGroupBuy ? `${campaign.groupSize ?? 3} 人` : '活动'}</span>
              </div>
            </SlideShell>
          );
        })}
      </div>
    </section>
  );
}

function FeedInfoTip() {
  const [open, setOpen] = useState(false);

  return (
    <span className="home-feed-tip">
      <button
        type="button"
        className="home-feed-tip__trigger"
        aria-label="查看货源范围说明"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        onBlur={() => setOpen(false)}
      >
        <Icon name="info" size={14} />
      </button>
      {open ? (
        <span className="home-feed-tip__bubble" role="tooltip">
          首页只展示最新上架的 60 个资源；查看全部资源请前往「全部货源」或使用搜索。
        </span>
      ) : null}
    </span>
  );
}

export default function HomePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [home, setHome] = useState<HomeState>({ categories: FALLBACK_CATEGORIES, featured: [], bundles: [], banners: [], campaigns: [], stats: undefined, siteSettings: undefined });
  const [feed, setFeed] = useState<FeedState>({ items: [], total: 0, totalAvailable: 0, loading: true, error: '' });
  const category = readHomeCategory(searchParams.get('category'));
  const sort = readHomeSort(searchParams.get('sort'));
  const page = readHomePage(searchParams.get('page'));
  const [sortOpen, setSortOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchDraft, setSearchDraft] = useState('');
  const feedRef = useRef<HTMLDivElement>(null);
  const grid = useCatalogGrid();
  const pageSize = grid.columns * grid.rows;

  useEffect(() => {
    let active = true;

    fetchHome()
      .then((data) => {
        if (!active) return;
        setHome({
          categories: data.categories?.length ? data.categories : FALLBACK_CATEGORIES,
          featured: data.featuredResources ?? [],
          bundles: data.bundles ?? [],
          banners: data.banners ?? [],
          campaigns: data.campaigns ?? [],
          stats: data.stats,
          siteSettings: data.siteSettings,
        });
      })
      .catch(() => {
        if (active) setHome((current) => ({ ...current, categories: FALLBACK_CATEGORIES }));
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setFeed((current) => ({ ...current, loading: true, error: '' }));

    fetchResources({ category, sort, page, pageSize, maxItems: 60 })
      .then((payload) => {
        if (!active) return;
        setFeed({
          items: payload.items,
          total: payload.total ?? payload.items.length,
          totalAvailable: payload.totalAvailable ?? payload.total ?? payload.items.length,
          loading: false,
          error: '',
        });
      })
      .catch(() => {
        if (!active) return;
        setFeed((current) => ({
          ...current,
          loading: false,
          error: '货源暂时没加载出来，请稍后重试。',
        }));
      });

    return () => {
      active = false;
    };
  }, [category, sort, page, pageSize, reloadKey]);

  const featuredSource = useMemo<ResourceCardData[]>(
    () => (home.featured.length ? home.featured : feed.items),
    [home.featured, feed.items],
  );
  const carouselSlides = useMemo<CarouselSlide[]>(() => {
    const configured: Array<{ order: number; tie: number; slide: CarouselSlide }> = [];
    home.banners.forEach((banner, index) => {
      configured.push({
        order: banner.sortOrder ?? index,
        tie: 0,
        slide: {
          kind: 'banner',
          id: String(banner.id),
          title: banner.title,
          subtitle: banner.subtitle,
          imageUrl: banner.imageUrl,
          href: banner.linkUrl || '/',
          linkText: banner.linkText,
          badge: banner.badge,
        },
      });
    });
    (home.bundles ?? []).filter((bundle) => bundle.isFeatured !== false).forEach((bundle) => {
      configured.push({
        order: bundle.carouselSortOrder ?? 0,
        tie: 2,
        slide: {
          kind: 'bundle',
          id: bundle.id,
          title: bundle.title,
          subtitle: bundle.summary,
          imageUrl: bundle.coverImage,
          href: `/bundles/${encodeURIComponent(bundle.slug)}`,
          price: bundle.currentPrice ?? bundle.price ?? 0,
          badge: bundle.badge,
          resourceCount: bundle.includedResourceCount ?? bundle.resourceIds?.length ?? 0,
        },
      });
    });
    return configured
      .sort((left, right) => left.order - right.order || left.tie - right.tie)
      .map((item) => item.slide);
  }, [home.banners, home.bundles]);
  const showSpotlight = !category && sort === 'latest' && carouselSlides.length > 0;

  const pageCount = Math.max(1, Math.ceil(feed.total / pageSize));
  const currentPage = Math.min(Math.max(page, 1), pageCount);
  const visible = feed.items;
  const sourceCount = feed.loading
    ? null
    : category
      ? feed.totalAvailable ?? feed.total
      : home.stats?.resources ?? feed.totalAvailable ?? feed.total;
  const sortLabel = SORTS.find((item) => item.value === sort)?.label ?? SORTS[0].label;
  const categoryLabel = category ? home.categories.find((item) => item.slug === category)?.name ?? '全部资源' : '全部资源';

  const hotTags = useMemo(() => {
    const tags = new Set<string>();
    featuredSource.forEach((resource) => {
      resource.tags?.forEach((tag) => {
        const value = tag.trim();
        if (value && value.length <= 6) tags.add(value);
      });
    });
    return [...tags].slice(0, 6);
  }, [featuredSource]);

  const [tagLimit, setTagLimit] = useState(6);

  useEffect(() => {
    function updateTagLimit() {
      const available = Math.min(window.innerWidth, 1180) - (window.innerWidth >= 720 ? 64 : 32);
      let used = 52; // 「快捷搜索」label + gap
      let count = 0;
      for (const tag of hotTags) {
        const estimated = tag.length * 12 + 16;
        const nextWidth = used + estimated + (count > 0 ? 4 : 0);
        if (nextWidth > available) break;
        used = nextWidth;
        count += 1;
      }
      setTagLimit(Math.max(1, Math.min(6, count)));
    }

    updateTagLimit();
    window.addEventListener('resize', updateTagLimit);
    return () => window.removeEventListener('resize', updateTagLimit);
  }, [hotTags]);

  const visibleHotTags = hotTags.slice(0, tagLimit);

  const hiddenHomeSections = useMemo(
    () => new Set(parseSectionList(home.siteSettings?.hiddenHomeSections)),
    [home.siteSettings?.hiddenHomeSections],
  );
  const homeModuleOrder = useMemo<HomeModuleKey[]>(() => {
    const configured = parseSectionList(home.siteSettings?.featuredSectionOrder)
      .filter((key): key is HomeModuleKey => (HOME_MODULES as readonly string[]).includes(key));
    const order = [...new Set(configured)];
    HOME_MODULES.forEach((key) => {
      if (!order.includes(key)) order.push(key);
    });
    return order;
  }, [home.siteSettings?.featuredSectionOrder]);

  const heroTitle = home.siteSettings?.heroTitle?.trim()
    || (sourceCount === null ? '正在同步货源' : `${countFormat.format(sourceCount)} 个货源，直接开站`);
  const heroSubtitle = home.siteSettings?.heroSubtitle?.trim()
    || '源码、服务端、建站教程，拍下即交付。';
  const brandName = home.siteSettings?.siteName?.trim() || home.siteSettings?.logoText?.trim() || '拾源';

  function updateFeedQuery(updates: { category?: string | null; sort?: FeedSort | null; page?: number | null }) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);

      if ('category' in updates) {
        const value = updates.category?.trim();
        if (value) next.set('category', value);
        else next.delete('category');
      }

      if ('sort' in updates) {
        if (updates.sort && updates.sort !== 'latest') next.set('sort', updates.sort);
        else next.delete('sort');
      }

      if ('page' in updates) {
        const value = typeof updates.page === 'number' && Number.isInteger(updates.page) && updates.page > 1
          ? updates.page
          : 1;
        if (value > 1) next.set('page', String(value));
        else next.delete('page');
      }

      return next;
    });
  }

  function goToPage(nextPage: number) {
    const clamped = Math.min(Math.max(nextPage, 1), pageCount);
    updateFeedQuery({ page: clamped });
    window.requestAnimationFrame(() => {
      feedRef.current?.scrollIntoView?.({ block: 'start' });
    });
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const keyword = searchDraft.trim();
    navigate(keyword ? `/search?q=${encodeURIComponent(keyword)}` : '/search');
  }

  const feedSection = (
      <div key="feed" ref={feedRef} className="home-feed-wrap">
        <div className="home-feed-head">
          <div className="home-feed-head__copy">
            <h2>
              {category ? categoryLabel : '最新货源'}
              <FeedInfoTip />
            </h2>
            <p>{sourceCount === null ? '正在同步货源' : `${countFormat.format(sourceCount)} 个在售`}</p>
          </div>
          <div className="home-feed-controls">
            {!hiddenHomeSections.has('categories') ? (
              <button type="button" className="home-sort" onClick={() => setCategoryOpen(true)}>
                {categoryLabel}
                <Icon name="chevron-down" size={15} />
              </button>
            ) : null}
            <button type="button" className="home-sort" onClick={() => setSortOpen(true)}>
              {sortLabel}
              <Icon name="chevron-down" size={15} />
            </button>
          </div>
        </div>

        {feed.loading ? (
          <div className="home-feed" aria-label="正在加载货源" role="status" style={{ '--home-columns': grid.columns } as CSSProperties}>
            {Array.from({ length: pageSize }).map((_, index) => (
              <div className="home-skeleton" key={index} aria-hidden="true">
                <span className="home-skeleton__cover" />
                <span className="home-skeleton__line" />
                <span className="home-skeleton__line home-skeleton__line--short" />
              </div>
            ))}
          </div>
        ) : feed.error ? (
          <div className="home-error" role="alert">
            <p>{feed.error}</p>
            <button type="button" onClick={() => setReloadKey((key) => key + 1)}>
              重试
            </button>
          </div>
        ) : visible.length > 0 ? (
          <>
            <div
              className="home-feed"
              data-columns={grid.columns}
              data-rows={grid.rows}
              style={{ '--home-columns': grid.columns } as CSSProperties}
            >
              {visible.map((resource) => (
                <ResourceCard key={resource.id} resource={resource} variant="market" />
              ))}
            </div>

            <PagePager
              page={currentPage}
              pageCount={pageCount}
              onPageChange={goToPage}
              ariaLabel="货源分页"
            />
          </>
        ) : (
          <div className="home-empty">
            <p>这个分类暂时没有货源。</p>
            <button type="button" onClick={() => updateFeedQuery({ category: null, page: 1 })}>
              看全部分类
            </button>
          </div>
        )}
      </div>

  );

  return (
    <main className="home-page">
      <section className="home-market" aria-labelledby="home-title">
        <div className="home-market__head">
          <div className="home-market__title">
            <h1 id="home-title">{heroTitle}</h1>
            <p>{heroSubtitle}</p>
          </div>
          {!hiddenHomeSections.has('search') ? (
            <form className="home-search" role="search" onSubmit={submitSearch}>
              <Icon name="search" size={20} />
              <input
                type="search"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder="搜源码、服务端、商城、教程..."
                aria-label="搜索货源"
              />
              <button type="submit">搜索</button>
            </form>
          ) : null}
        </div>

        {visibleHotTags.length ? (
          <div className="home-tags" aria-label="快捷搜索">
            <span>快捷搜索</span>
            {visibleHotTags.map((tag) => (
              <button
                type="button"
                key={tag}
                onClick={() => navigate(`/search?tag=${encodeURIComponent(tag)}`)}
              >
                {tag}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {homeModuleOrder.map((module) => {
        if (hiddenHomeSections.has(module)) return null;
        if (module === 'featuredResources') {
          return showSpotlight ? <HomeCarousel key={module} slides={carouselSlides} /> : null;
        }
        if (module === 'campaigns') return <HomeActivities key={module} campaigns={home.campaigns} />;
        return feedSection;
      })}

      <footer className="home-footer">
        <div className="home-footer__brand">
          <span className="home-footer__name">{brandName}<span aria-hidden="true">.</span></span>
          <strong>数字货源商店</strong>
          <p>源码、服务端、建站教程，面向站长的数字货源商店。</p>
        </div>
        <nav className="home-footer__links" aria-label="页脚导航">
          <Link to="/resources">全部货源</Link>
          <Link to="/bundles">组合包</Link>
          <Link to="/vip">会员</Link>
          <Link to="/articles">教程</Link>
          <Link to="/topics">专题</Link>
          <Link to="/qa">问答</Link>
          <Link to="/legal/about">关于</Link>
          <Link to="/legal/terms">协议</Link>
          <Link to="/legal/privacy">隐私</Link>
          <Link to="/legal/copyright">侵权投诉</Link>
        </nav>
        <p className="home-footer__note">资源通过网盘交付，购买后可在「已购」或订单详情中查看交付内容。</p>
      </footer>

      <BottomSheet open={categoryOpen} onClose={() => setCategoryOpen(false)} title="选择分类">
        <div className="home-sort-sheet">
          <button
            type="button"
            aria-pressed={category === undefined}
            className={category === undefined ? 'home-sort-option home-sort-option--active' : 'home-sort-option'}
            onClick={() => {
              updateFeedQuery({ category: null, page: 1 });
              setCategoryOpen(false);
            }}
          >
            <span>全部资源</span>
            {category === undefined ? <Icon name="check" size={18} /> : null}
          </button>
          {home.categories.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={category === item.slug}
              className={category === item.slug ? 'home-sort-option home-sort-option--active' : 'home-sort-option'}
              onClick={() => {
                updateFeedQuery({ category: item.slug, page: 1 });
                setCategoryOpen(false);
              }}
            >
              <span>{item.name}</span>
              {category === item.slug ? <Icon name="check" size={18} /> : null}
            </button>
          ))}
        </div>
      </BottomSheet>

      <BottomSheet open={sortOpen} onClose={() => setSortOpen(false)} title="排序">
        <div className="home-sort-sheet">
          {SORTS.map((item) => (
            <button
              type="button"
              key={item.value}
              aria-pressed={sort === item.value}
              className={sort === item.value ? 'home-sort-option home-sort-option--active' : 'home-sort-option'}
              onClick={() => {
                updateFeedQuery({ sort: item.value, page: 1 });
                setSortOpen(false);
              }}
            >
              <span>{item.label}</span>
              {sort === item.value ? <Icon name="check" size={18} /> : null}
            </button>
          ))}
        </div>
      </BottomSheet>
    </main>
  );
}
