import type { ResourceDetail } from '../../entities/resource/detailApi';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { Button } from '../../shared/ui/Button';
import './ResourcePurchaseSheet.css';

type ResourcePurchaseSheetMode = 'purchase' | 'vipUnlock';

type ResourcePurchaseSheetProps = {
  open: boolean;
  resource: ResourceDetail;
  priceText: string;
  mode?: ResourcePurchaseSheetMode;
  loading?: boolean;
  errorMessage?: string;
  onSubmit: () => void;
  onClose: () => void;
};

export function ResourcePurchaseSheet({
  open,
  resource,
  priceText,
  mode = 'purchase',
  loading = false,
  errorMessage = '',
  onSubmit,
  onClose,
}: ResourcePurchaseSheetProps) {
  const isVipUnlock = mode === 'vipUnlock';

  return (
    <BottomSheet open={open} onClose={onClose} title={isVipUnlock ? '会员免费获取' : '确认购买'}>
      <div className="resource-purchase-sheet">
        <div className="resource-purchase-sheet__summary">
          {resource.coverImage ? <img src={resource.coverImage} alt="" /> : null}
          <div>
            <p className="resource-purchase-sheet__eyebrow">{isVipUnlock ? '会员权益' : '资源购买'}</p>
            <h3>{resource.title}</h3>
            {resource.summary ? <p>{resource.summary}</p> : null}
          </div>
        </div>

        <dl className="resource-purchase-sheet__meta">
          <div>
            <dt>{isVipUnlock ? '会员应付' : '应付金额'}</dt>
            <dd>{isVipUnlock ? '⭐0' : priceText}</dd>
          </div>
          <div>
            <dt>交付方式</dt>
            <dd>购买成功后开放资源交付入口</dd>
          </div>
        </dl>

        <p className="resource-purchase-sheet__notice">
          {isVipUnlock ? '确认后将创建会员权益订单并进入支付确认。' : '提交订单后将进入支付确认。'}
        </p>
        {errorMessage ? <p className="resource-purchase-sheet__error" role="alert">{errorMessage}</p> : null}
        <Button type="button" onClick={onSubmit} disabled={loading}>
          {loading ? '下单中...' : isVipUnlock ? '确认免费获取' : '提交订单'}
        </Button>
      </div>
    </BottomSheet>
  );
}
