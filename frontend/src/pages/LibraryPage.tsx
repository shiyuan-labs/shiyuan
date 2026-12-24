import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RequireAuth } from '../features/auth/RequireAuth';
import { fetchUserOrders } from '../entities/order/api';
import type { UserOrder } from '../entities/order/types';
import { fetchResourcesBySlugs } from '../entities/resource/api';
import type { Resource, ResourceCardData } from '../entities/resource/types';
import { CollectionRail, type CollectionRailGroup } from '../shared/ui/CollectionRail';
import { Icon } from '../shared/ui/Icon';
import { PageState } from '../shared/ui/PageState';
import { ResourceCard } from '../widgets/ResourceCard';
import '../shared/ui/CollectionPage.css';
import '../shared/styles/market-pages.css';

const CATEGORY_DEFS = [
  { slug: 'mobile', label: '手游资源' },
  { slug: 'pc', label: '端游资源' },
  { slug: 'web', label: '网站源码' },
  { slug: 'guide', label: '搭建教程' },
];

type PurchasedResource = {
  resource: Resource;
  orderNo: string;
  amount?: number;
};

type PurchasedBundle = {
  orderNo: string;
  title: string;
  slugs: string[];
  amount?: number;
};

function categorySlug(resource: Resource) {
  if (!resource.category) return 'other';
  return typeof resource.category === 'string' ? resource.category : resource.category.slug;
}

function orderSlugs(order: UserOrder) {
  if (order.resources?.length) return order.resources.map((resource) => resource.slug);
  if (order.resourceSlugs?.length) return order.resourceSlugs;
  return order.resourceSlug ? [order.resourceSlug] : [];
}

function toCardData(resource: Resource): ResourceCardData {
  return {
    id: resource.id,
    slug: resource.slug,
    title: resource.title,
    price: resource.price,
    memberPrice: resource.memberPrice,
    currentPrice: resource.currentPrice,
    vipFree: resource.vipFree,
    lifetimeMemberFree: resource.lifetimeMemberFree,
    consignment: resource.consignment,
    purchased: resource.purchased,
    coverImage: resource.coverImage,
    category: resource.category,
    tags: resource.tags,
    sales: resource.sales,
    inventoryAvailable: resource.inventoryAvailable,
  };
}

function LibraryContent() {
  const [orders, setOrders] = useState<UserOrder[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeKey, setActiveKey] = useState('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;

    fetchUserOrders()
      .then(async (nextOrders) => {
        if (!active) return;
        setOrders(nextOrders);

        const slugs = [...new Set(
          nextOrders
            .filter((order) => order.status === 'Paid')
            .flatMap(orderSlugs),
        )];
        const nextResources = await fetchResourcesBySlugs(slugs);
        if (active) {
          setResources(nextResources);
        }
      })
      .catch(() => {
        if (active) setError('已购资源加载失败，请稍后重试。');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const resourceMap = useMemo(() => {
    const map = new Map<string, Resource>();
    resources.forEach((resource) => map.set(resource.slug, resource));
    return map;
  }, [resources]);

  const { purchasedResources, purchasedBundles } = useMemo(() => {
    const paidOrders = orders.filter((order) => order.status === 'Paid');
    const resourceBySlug = new Map<string, PurchasedResource>();
    const bundles: PurchasedBundle[] = [];

    paidOrders.forEach((order) => {
      const slugs = orderSlugs(order);
      if (!slugs.length) return;
      const isRecharge = order.type === 'Recharge';
      if (isRecharge) {
        slugs.forEach((slug) => {
          const resource = resourceMap.get(slug);
          if (resource) {
            resourceBySlug.set(resource.slug, {
              resource,
              orderNo: order.orderNo,
              amount: 0,
            });
          }
        });
        return;
      }
      const isBundle = order.type === 'Bundle' || Boolean(order.bundleSlug) || slugs.length > 1;

      if (isBundle) {
        bundles.push({
          orderNo: order.orderNo,
          title: order.title,
          slugs,
          amount: order.amount,
        });
        return;
      }

      const resource = resourceMap.get(slugs[0]);
      if (!resource) return;
      resourceBySlug.set(resource.slug, {
        resource,
        orderNo: order.orderNo,
        amount: order.amount,
      });
    });

    return {
      purchasedResources: Array.from(resourceBySlug.values()),
      purchasedBundles: bundles,
    };
  }, [orders, resourceMap]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase();
    if (!keyword) return { resources: purchasedResources, bundles: purchasedBundles };
    const matchesResource = (item: PurchasedResource) => [
      item.resource.title,
      item.resource.slug,
      item.resource.summary,
      item.resource.tags?.join(' '),
      item.orderNo,
      item.resource.category ? (typeof item.resource.category === 'string' ? item.resource.category : item.resource.category.name) : '',
    ].some((value) => value?.toLocaleLowerCase().includes(keyword));
    const matchesBundle = (bundle: PurchasedBundle) => [
      bundle.title,
      bundle.orderNo,
      ...bundle.slugs.flatMap((slug) => [slug, resourceMap.get(slug)?.title ?? '']),
    ].some((value) => value?.toLocaleLowerCase().includes(keyword));
    return {
      resources: purchasedResources.filter(matchesResource),
      bundles: purchasedBundles.filter(matchesBundle),
    };
  }, [purchasedBundles, purchasedResources, query, resourceMap]);

  const groups = useMemo<CollectionRailGroup[]>(() => {
    const counts = new Map<string, number>();
    filtered.resources.forEach(({ resource }) => {
      const slug = categorySlug(resource);
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    });

    return [
      {
        key: 'all',
        label: '全部资源',
        count: filtered.resources.length + filtered.bundles.length,
      },
      {
        key: 'independent',
        label: '独立资源',
        count: filtered.resources.length,
        children: CATEGORY_DEFS.map((category) => ({
          key: category.slug,
          label: category.label,
          count: counts.get(category.slug) ?? 0,
        })),
      },
      { key: 'bundles', label: '组合包资源', count: filtered.bundles.length },
    ];
  }, [filtered]);

  const activeLabel = useMemo(() => {
    for (const group of groups) {
      if (group.key === activeKey) return group.label;
      const child = group.children?.find((item) => item.key === activeKey);
      if (child) return child.label;
    }
    return '全部资源';
  }, [activeKey, groups]);

  const visibleResources = useMemo(() => {
    if (activeKey === 'bundles') return [];
    if (activeKey === 'all' || activeKey === 'independent') return filtered.resources;
    return filtered.resources.filter(({ resource }) => categorySlug(resource) === activeKey);
  }, [activeKey, filtered.resources]);

  const visibleBundles = useMemo(() => {
    if (activeKey === 'all' || activeKey === 'bundles') return filtered.bundles;
    return [];
  }, [activeKey, filtered.bundles]);

  const totalVisible = visibleResources.length + visibleBundles.length;

  return (
    <main className="collection-page">
      <header className="collection-head">
        <h1>已购</h1>
        <p>
          {purchasedResources.length + purchasedBundles.length > 0
            ? `${purchasedResources.length} 个资源，${purchasedBundles.length} 个组合包`
            : '购买或会员领取后，交付凭证会归档在这里'}
        </p>
        <div className="library-search" role="search">
          <Icon name="search" size={17} />
          <input
            type="search"
            aria-label="搜索已购资源"
            placeholder="搜索资源、组合包或订单号"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <button type="button" onClick={() => setQuery('')} aria-label="清空已购搜索">
              <Icon name="close" size={16} />
            </button>
          ) : null}
        </div>
      </header>

      <div className="collection-body">
        <CollectionRail
          label="已购分类"
          groups={groups}
          activeKey={activeKey}
          onSelect={setActiveKey}
        />

        <section className="collection-content">
          <div className="collection-content__head">
            <h2>{activeLabel}</h2>
            <span>{totalVisible} 项</span>
          </div>

          {loading ? <PageState variant="loading" title="正在加载已购资源" /> : null}
          {error ? <PageState variant="error" title="已购资源加载失败" description={error} /> : null}

          {!loading && !error && totalVisible === 0 ? (
            <div className="collection-empty">
              {query.trim() ? (
                <>
                  <p>没有找到与“{query.trim()}”匹配的已购资源。</p>
                  <button type="button" className="collection-empty__action" onClick={() => setQuery('')}>清空搜索</button>
                </>
              ) : (
                <>
                  <p>
                    {activeKey === 'bundles'
                      ? '还没有已购组合包。'
                      : activeKey === 'all' || activeKey === 'independent'
                        ? '还没有已购资源。购买或会员领取后会出现在这里。'
                        : '这个分类还没有已购资源。'}
                  </p>
                  <Link to="/">回首页看货源</Link>
                </>
              )}
            </div>
          ) : null}

          {!loading && !error && visibleResources.length > 0 ? (
            <div className="collection-list">
              {activeKey === 'all' ? <h3 className="collection-subhead">独立资源</h3> : null}
              {visibleResources.map(({ resource, orderNo, amount }) => (
                <div key={resource.slug} className="collection-resource">
                  <ResourceCard resource={toCardData(resource)} variant="row" />
                  <p className="collection-resource__meta">
                    {typeof amount === 'number' && amount === 0 ? '会员领取' : '已购'}，订单 {orderNo}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {!loading && !error && visibleBundles.length > 0 ? (
            <div className="collection-bundles">
              {visibleResources.length > 0 ? <h3 className="collection-subhead">组合包</h3> : null}
              {visibleBundles.map((bundle) => (
                <article className="collection-bundle" key={bundle.orderNo}>
                  <p className="collection-bundle__kind">组合包</p>
                  <h3>{bundle.title}</h3>
                  <p className="collection-bundle__meta">
                    {bundle.slugs.length} 个资源
                    {typeof bundle.amount === 'number' && bundle.amount === 0 ? '，会员领取' : '，已购'}
                  </p>
                  <ul>
                    {bundle.slugs.map((slug) => (
                      <li key={slug}>{resourceMap.get(slug)?.title ?? slug}</li>
                    ))}
                  </ul>
                  <Link className="collection-bundle__link" to={`/orders/${encodeURIComponent(bundle.orderNo)}`}>
                    查看订单
                  </Link>
                </article>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}

export default function LibraryPage() {
  return (
    <RequireAuth>
      <LibraryContent />
    </RequireAuth>
  );
}
