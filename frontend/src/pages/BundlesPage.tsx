import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchBundles, type BundleDto } from '../entities/bundle/api';
import { Card } from '../shared/ui/Card';
import { formatPriceAsStars } from '../shared/format/stars';
import { useBundlesPageConfig } from '../entities/pageConfig/pageConfigHooks';
import './BundlesPage.css';

type BundlesState = {
  bundles: BundleDto[];
  loading: boolean;
  errorMessage: string;
};

function bundleResourceCount(bundle: BundleDto) {
  return bundle.includedResourceCount ?? bundle.resourceIds?.length ?? 0;
}

export default function BundlesPage() {
  const [state, setState] = useState<BundlesState>({ bundles: [], loading: true, errorMessage: '' });
  const config = useBundlesPageConfig();

  useEffect(() => {
    let active = true;

    fetchBundles()
      .then((bundles) => {
        if (active) setState({ bundles, loading: false, errorMessage: '' });
      })
      .catch(() => {
        if (active) setState({ bundles: [], loading: false, errorMessage: config.errorText });
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="bundles-page">
      <section className="bundles-page__hero" aria-labelledby="bundles-title">
        <p className="bundles-page__eyebrow">{config.heroSubtitle}</p>
        <h1 id="bundles-title">{config.heroTitle}</h1>
        <p>{config.heroDescription}</p>
      </section>

      {state.errorMessage ? <p className="bundles-page__state" role="alert">{state.errorMessage}</p> : null}
      {state.loading ? <p className="bundles-page__state">{config.loadingText}</p> : null}
      {!state.loading && !state.errorMessage && state.bundles.length === 0 ? (
        <p className="bundles-page__state">{config.emptyText}</p>
      ) : null}

      {!state.loading && !state.errorMessage && state.bundles.length > 0 ? (
        <ul className="bundles-page__list" aria-label="组合包列表">
          {state.bundles.map((bundle) => (
            <li key={bundle.id}>
              <Card as="article" className="bundles-page__card">
                {bundle.coverImage ? (
                  <img
                    src={bundle.coverImage}
                    alt=""
                    className="bundles-page__cover"
                    loading="lazy"
                    decoding="async"
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = '/covers/bundle.jpg';
                    }}
                  />
                ) : null}
                <div className="bundles-page__card-body">
                  <div className="bundles-page__badges" aria-label="组合包标签">
                    {bundle.isFeatured ? <span className="bundles-page__badge bundles-page__badge--featured">Featured</span> : null}
                    {bundle.badge ? <span className="bundles-page__badge">{bundle.badge}</span> : null}
                    {bundle.purchased ? (
                      <span className="bundles-page__badge bundles-page__badge--owned">已购买</span>
                    ) : bundle.hasPurchasedResource ? (
                      <span className="bundles-page__badge bundles-page__badge--partial">部分已购</span>
                    ) : (bundle.vipFreeResourceCount ?? 0) > 0 ? (
                      <span className="bundles-page__badge bundles-page__badge--partial">会员抵扣</span>
                    ) : null}
                  </div>
                  <h2>
                    <Link to={`/bundles/${encodeURIComponent(bundle.slug)}`}>{bundle.title}</Link>
                  </h2>
                  {bundle.summary ? <p>{bundle.summary}</p> : null}
                  <dl className="bundles-page__metrics" aria-label={`${bundle.title} 信息`}>
                    <div>
                      <dt>资源数量</dt>
                      <dd>{bundleResourceCount(bundle)} 个资源</dd>
                    </div>
                    {typeof bundle.savingsAmount === 'number' && bundle.savingsAmount > 0 ? (
                      <div>
                        <dt>节省金额</dt>
                        <dd>节省 {formatPriceAsStars(bundle.savingsAmount)}</dd>
                      </div>
                    ) : null}
                    {bundle.currentPrice !== bundle.price ? (
                      <div>
                        <dt>套餐价</dt>
                        <dd>套餐价 {formatPriceAsStars(bundle.price)}</dd>
                      </div>
                    ) : null}
                    <div>
                      <dt>
                        {bundle.hasPurchasedResource && !bundle.purchased
                          ? '剩余补差'
                          : (bundle.vipFreeResourceCount ?? 0) > 0 && !bundle.purchased
                            ? '会员抵扣后'
                            : '当前价'}
                      </dt>
                      <dd>
                        {bundle.hasPurchasedResource && !bundle.purchased
                          ? formatPriceAsStars(bundle.remainingPrice)
                          : (bundle.vipFreeResourceCount ?? 0) > 0 && !bundle.purchased
                            ? formatPriceAsStars(bundle.remainingPrice)
                            : `当前价 ${formatPriceAsStars(bundle.currentPrice)}`}
                      </dd>
                    </div>
                  </dl>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
