import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { createRechargeOrder, fetchRechargeCatalog } from '../entities/recharge/api';
import { useStarRechargePageConfig } from '../entities/pageConfig/pageConfigHooks';
import { getUserSession } from '../features/auth/authStore';
import { createApiError } from '../shared/api/http';
import { formatStarAmount } from '../shared/format/stars';
import { Button } from '../shared/ui/Button';
import { PageState } from '../shared/ui/PageState';
import './StarRechargePage.css';
import '../shared/styles/market-pages.css';

export default function StarRechargePage() {
  const config = useStarRechargePageConfig();
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const catalogQuery = useQuery({
    queryKey: ['recharge-catalog'],
    queryFn: fetchRechargeCatalog,
    staleTime: 60_000,
  });

  const catalog = catalogQuery.data;
  const packages = catalog?.packages ?? [];
  const selected = packages.find((item) => item.id === selectedId) ?? packages[0] ?? null;

  async function handleSubmit() {
    if (!selected || submitting) return;
    if (!getUserSession()) {
      navigate(`/login?redirect=${encodeURIComponent('/recharge')}`);
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const order = await createRechargeOrder(selected.id);
      navigate(`/pay/${encodeURIComponent(order.orderNo)}`);
    } catch (reason: unknown) {
      setError(createApiError(reason).message || '充值订单创建失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  if (catalogQuery.isLoading) {
    return <PageState variant="loading" title="充值信息加载中" description="正在确认充值套餐和支付通道。" />;
  }

  if (catalogQuery.error || !catalog) {
    return (
      <PageState
        variant="error"
        title="充值信息加载失败"
        description={catalogQuery.error instanceof Error ? catalogQuery.error.message : '请稍后重试'}
      />
    );
  }

  return (
    <section className="star-recharge-page" aria-labelledby="star-recharge-title">
      <div className="star-recharge-page__hero">
        <p className="page-eyebrow">{config.heroEyebrow}</p>
        <h1 id="star-recharge-title">{config.heroTitle}</h1>
        <p>{config.heroDescription}</p>
      </div>

      {!catalog.enabled ? (
        <div className="star-recharge-page__maintenance" role="status">
          <h2>充值通道维护中</h2>
          <p>{catalog.message || '充值通道维护中，暂时无法充值；如有需要请通过站内工单联系。'}</p>
        </div>
      ) : packages.length === 0 ? (
        <div className="star-recharge-page__maintenance" role="status">
          <h2>暂无充值套餐</h2>
          <p>管理员正在配置充值套餐，请稍后再试。</p>
        </div>
      ) : (
        <>
          <div className="star-recharge-page__rate">
            <strong>1 CNY = 1 星币</strong>
            <span>充值获得的是星币；签到币只能通过每日签到获得。</span>
          </div>

          <div className="star-recharge-page__packages" aria-label="充值套餐">
            {packages.map((item) => {
              const active = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  className={`star-recharge-page__package${active ? ' is-active' : ''}`}
                  onClick={() => { setSelectedId(item.id); setError(''); }}
                >
                  <span className="star-recharge-page__package-head">
                    <strong>{item.name}</strong>
                    {item.badge ? <em>{item.badge}</em> : null}
                  </span>
                  <span className="star-recharge-page__package-price">
                    ¥{Number(item.payAmountCny).toFixed(2)}
                  </span>
                  <span className="star-recharge-page__package-stars">
                    到账 {formatStarAmount(item.totalStars)} 星币
                  </span>
                  {item.bonusStars > 0 ? (
                    <span className="star-recharge-page__package-bonus">
                      含赠送 {formatStarAmount(item.bonusStars)} 星币
                    </span>
                  ) : null}
                  {item.bonusResources.length > 0 ? (
                    <span className="star-recharge-page__package-extra">
                      赠资源：{item.bonusResources.map((resource) => resource.title).join('、')}
                    </span>
                  ) : null}
                  {item.bonusMembership ? (
                    <span className="star-recharge-page__package-extra">
                      赠会员：{item.bonusMembership.name}
                      {item.bonusMembership.isLifetime ? '（终身）' : `（${item.bonusMembership.days} 天）`}
                    </span>
                  ) : null}
                  {item.description ? <span className="star-recharge-page__package-desc">{item.description}</span> : null}
                </button>
              );
            })}
          </div>

          <div className="star-recharge-page__summary">
            <div>
              <span>应付金额</span>
              <strong>¥{selected ? Number(selected.payAmountCny).toFixed(2) : '0.00'}</strong>
            </div>
            <div>
              <span>预计到账</span>
              <strong>{selected ? formatStarAmount(selected.totalStars) : '0'} 星币</strong>
            </div>
          </div>

          <p className="star-recharge-page__hint">{config.confirmHint}</p>
          <p className="star-recharge-page__hint">支付成功后将自动跳转支付页，完成支付后星币即时到账。</p>
          {error ? <p className="star-recharge-page__error" role="alert">{error}</p> : null}
          <Button type="button" onClick={() => void handleSubmit()} disabled={!selected || submitting}>
            {submitting ? config.submittingText : config.submitButtonText}
          </Button>
        </>
      )}

      {!catalog.enabled ? <p className="star-recharge-page__hint">充值通道维护期间不会创建充值订单，也不会扣款。</p> : null}
    </section>
  );
}
