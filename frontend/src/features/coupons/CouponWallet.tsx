import { useEffect, useState } from 'react';
import { fetchMyCoupons, redeemCoupon, type UserCoupon } from '../../entities/coupon/api';
import { createApiError } from '../../shared/api/http';
import { formatDateTime } from '../../shared/format/date';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { Button } from '../../shared/ui/Button';
import './CouponWallet.css';

const statusText: Record<string, string> = {
  available: '可使用',
  used: '已使用',
  expired: '已过期',
  disabled: '已停用',
  notStarted: '未开始',
};

export function CouponWallet() {
  const [items, setItems] = useState<UserCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [redeemOpen, setRedeemOpen] = useState(false);
  const [code, setCode] = useState('');
  const [redeemError, setRedeemError] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [notice, setNotice] = useState('');

  function load() {
    setLoading(true);
    setError('');
    fetchMyCoupons()
      .then((payload) => setItems(payload.items))
      .catch((reason: unknown) => setError(createApiError(reason).message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function handleRedeem() {
    const value = code.trim();
    if (!value || redeeming) return;
    setRedeeming(true);
    setRedeemError('');
    try {
      const result = await redeemCoupon(value);
      setNotice(result.message || '优惠券已放入券包');
      setCode('');
      setRedeemOpen(false);
      load();
    } catch (reason: unknown) {
      setRedeemError(createApiError(reason).message);
    } finally {
      setRedeeming(false);
    }
  }

  return (
    <div className="coupon-wallet">
      <div className="coupon-wallet__head">
        <div>
          <p className="page-eyebrow">我的优惠</p>
          <h2>券包</h2>
          <p>兑换后台发放的优惠码，结算时可直接选择使用。</p>
        </div>
        <Button type="button" variant="member" onClick={() => { setRedeemOpen(true); setRedeemError(''); }}>
          去兑换
        </Button>
      </div>

      {notice ? <p className="coupon-wallet__notice" role="status">{notice}</p> : null}
      {error ? <p className="coupon-wallet__error" role="alert">{error}</p> : null}
      {loading ? <p className="coupon-wallet__state">券包加载中…</p> : null}
      {!loading && items.length === 0 ? (
        <div className="coupon-wallet__empty">
          <strong>还没有优惠券</strong>
          <p>点击“去兑换”，输入优惠码即可放入券包。</p>
        </div>
      ) : null}

      <div className="coupon-wallet__list" role="list">
        {items.map((coupon) => {
          const unavailable = coupon.status !== 'available';
          return (
            <article
              key={coupon.id}
              role="listitem"
              className={`coupon-wallet__card${unavailable ? ' coupon-wallet__card--disabled' : ''}`}
            >
              <div className="coupon-wallet__value">
                <strong>{coupon.discountLabel}</strong>
                <span>{statusText[coupon.status] ?? coupon.status}</span>
              </div>
              <div className="coupon-wallet__body">
                <div className="coupon-wallet__title-row">
                  <strong>{coupon.name}</strong>
                  <code>{coupon.code}</code>
                </div>
                <p>{coupon.scopeText}</p>
                <small>
                  {coupon.expiresAt ? `有效期至 ${formatDateTime(coupon.expiresAt)}` : '长期有效'}
                  {coupon.usedOrderNo ? ` · 已用于订单 ${coupon.usedOrderNo}` : ''}
                </small>
                {unavailable && coupon.unavailableReason ? (
                  <em>{coupon.unavailableReason}</em>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>

      <p className="coupon-wallet__cleanup-note">已使用和已过期的优惠券会在使用/过期 3 天后自动从券包清除。</p>

      <BottomSheet open={redeemOpen} onClose={() => setRedeemOpen(false)} title="兑换优惠券" showClose>
        <div className="coupon-redeem">
          <p>输入后台生成的优惠码，例如 <code>dis-xxxx-xxxx-xxxx</code>。</p>
          <label htmlFor="coupon-redeem-code">优惠码</label>
          <input
            id="coupon-redeem-code"
            value={code}
            autoComplete="off"
            placeholder="输入优惠码"
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') void handleRedeem(); }}
          />
          {redeemError ? <p className="coupon-redeem__error" role="alert">{redeemError}</p> : null}
          <Button type="button" onClick={handleRedeem} disabled={!code.trim() || redeeming}>
            {redeeming ? '兑换中…' : '确认兑换'}
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}
