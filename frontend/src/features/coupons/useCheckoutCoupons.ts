import { useEffect, useState } from 'react';
import { fetchCheckoutCoupons, type CheckoutCouponResponse, type CheckoutCouponParams } from '../../entities/coupon/api';
import { createApiError } from '../../shared/api/http';

type Params = CheckoutCouponParams & { enabled?: boolean };

export function useCheckoutCoupons({ enabled = true, ...params }: Params) {
  const [data, setData] = useState<CheckoutCouponResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setData(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError('');
    fetchCheckoutCoupons(params)
      .then((payload) => {
        if (active) setData(payload);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(createApiError(reason).message);
          setData(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
    // The primitive dependency list intentionally tracks context changes only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, params.orderType, params.resourceId, params.bundleId, params.planId, reloadKey]);

  return {
    data,
    loading,
    error,
    reload: () => setReloadKey((value) => value + 1),
  };
}
