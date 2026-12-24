import { useQuery } from '@tanstack/react-query';
import { fetchOnlinePaymentChannels } from '../entities/payment/api';
import { OnlinePaymentButton } from '../features/payment/OnlinePaymentButton';
import { BottomSheet } from '../shared/ui/BottomSheet';
import { Button } from '../shared/ui/Button';
import './PaymentSheet.css';

type PaymentSheetProps = {
  open: boolean;
  orderNo?: string;
  amountText: string;
  payableAmount?: number;
  checkInCoinBalance?: number | null;
  checkInCoinAmount?: number;
  onCheckInCoinAmountChange?: (value: number) => void;
  notice?: string;
  loading?: boolean;
  errorMessage?: string;
  onlinePayUrl?: string;
  orderType?: 'Resource' | 'Membership' | 'Recharge';
  onConfirm: () => void;
  onClose: () => void;
};

const defaultNotice = '请确认订单信息，支付成功后将自动打开资源交付。';

export function PaymentSheet({
  open,
  orderNo,
  amountText,
  payableAmount,
  checkInCoinBalance,
  checkInCoinAmount = 0,
  onCheckInCoinAmountChange,
  notice = defaultNotice,
  loading = false,
  errorMessage = '',
  onlinePayUrl,
  orderType,
  onConfirm,
  onClose,
}: PaymentSheetProps) {
  const maxCheckInCoins = Math.max(0, Math.min(
    Number(payableAmount ?? 0),
    Number(checkInCoinBalance ?? 0),
  ));
  const appliedCheckInCoins = Math.max(0, Math.min(Number(checkInCoinAmount || 0), maxCheckInCoins));
  const starPayable = Math.max(0, Number(payableAmount ?? 0) - appliedCheckInCoins);
  const onlineChannelsQuery = useQuery({
    queryKey: ['online-payment-channels', orderType],
    queryFn: () => fetchOnlinePaymentChannels(orderType!),
    enabled: Boolean(onlinePayUrl && orderType),
    staleTime: 5 * 60_000,
  });
  const onlineChannels = onlineChannelsQuery.data ?? [];

  return (
    <BottomSheet open={open} onClose={onClose} title="支付确认">
      <div className="payment-sheet">
        <p className="payment-sheet__eyebrow">订单支付</p>
        <dl className="payment-sheet__meta">
          <div>
            <dt>订单号</dt>
            <dd>{orderNo ?? '待生成'}</dd>
          </div>
          <div>
            <dt>应付金额</dt>
            <dd>{amountText}</dd>
          </div>
          {maxCheckInCoins > 0 && onCheckInCoinAmountChange ? (
            <div className="payment-sheet__checkin">
              <dt>签到币抵扣</dt>
              <dd>
                <input
                  aria-label="签到币抵扣金额"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max={maxCheckInCoins}
                  step="0.01"
                  value={checkInCoinAmount || ''}
                  placeholder="0"
                  onChange={(event) => {
                    const value = Math.max(0, Math.min(Number(event.target.value) || 0, maxCheckInCoins));
                    onCheckInCoinAmountChange(value);
                  }}
                />
              </dd>
            </div>
          ) : null}
          {appliedCheckInCoins > 0 ? (
            <>
              <div>
                <dt>签到币余额</dt>
                <dd>{Number(checkInCoinBalance ?? 0).toFixed(2)}</dd>
              </div>
              <div>
                <dt>实付星币</dt>
                <dd>{starPayable.toFixed(2)}</dd>
              </div>
            </>
          ) : null}
        </dl>
        {maxCheckInCoins > 0 ? (
          <p className="payment-sheet__notice">
            签到币余额 {Number(checkInCoinBalance ?? 0).toFixed(2)}，本单最多可抵扣 {maxCheckInCoins.toFixed(2)}；不填写则全部使用星币余额（或在线支付）。
          </p>
        ) : null}
        <p className="payment-sheet__notice">{notice}</p>
        {errorMessage ? <p className="payment-sheet__error" role="alert">{errorMessage}</p> : null}
        <Button type="button" onClick={onConfirm} disabled={loading || !orderNo}>
          {loading ? '支付中...' : '确认支付'}
        </Button>
        {onlinePayUrl && appliedCheckInCoins <= 0 && onlineChannels.length > 0 ? (
          <OnlinePaymentButton
            channels={onlineChannels}
            href={onlinePayUrl}
            className="payment-sheet__online-pay"
          />
        ) : null}
      </div>
    </BottomSheet>
  );
}
