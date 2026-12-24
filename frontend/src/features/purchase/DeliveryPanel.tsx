import { useEffect } from 'react';
import type { ResourceDelivery } from './orderApi';
import { formatDateTime } from '../../shared/format/date';
import { CopyButton } from '../../shared/ui/CopyButton';
import { DeliveryNotice } from '../../shared/ui/DeliveryNotice';
import { ResourceUsageNotice } from '../../shared/ui/ResourceUsageNotice';
import './DeliveryPanel.css';

type DeliveryPanelProps = {
  delivery: ResourceDelivery;
  open: boolean;
  onClose: () => void;
};

const SCROLL_LOCK_CLASS = 'delivery-scroll-lock';

export function DeliveryPanel({ delivery, open, onClose }: DeliveryPanelProps) {
  useEffect(() => {
    if (open) {
      document.body.classList.add(SCROLL_LOCK_CLASS);
    } else {
      document.body.classList.remove(SCROLL_LOCK_CLASS);
    }
    return () => {
      document.body.classList.remove(SCROLL_LOCK_CLASS);
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const panUrl = delivery.panUrl || delivery.delivery || '';
  const hasCredentials = Boolean(panUrl || delivery.extractionCode || typeof delivery.remainingOpenCount === 'number' || delivery.expiresAt);

  return (
    <div className="delivery-dialog-overlay" onClick={onClose}>
      <div
        className="delivery-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="资源交付信息"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="delivery-dialog__close" type="button" onClick={onClose} aria-label="关闭交付弹窗">
          关闭
        </button>

        {!hasCredentials ? (
          <div className="delivery-dialog__body">
            <p className="delivery-panel__eyebrow">交付信息</p>
            <h2>资源交付信息</h2>
            <p>暂无可展示的交付信息，请稍后重试或联系客服。</p>
          </div>
        ) : (
          <>
            <div className="delivery-dialog__body">
              <p className="delivery-panel__eyebrow">购买成功</p>
              <h2>资源交付信息</h2>
              <p>请及时保存网盘链接和提取码。</p>
            </div>
            <dl className="delivery-panel__meta">
              <div>
                <dt>网盘链接</dt>
                <dd>
                  {panUrl ? (
                    <span className="delivery-panel__link-row">
                      <a href={panUrl} target="_blank" rel="noreferrer">
                        {panUrl}
                      </a>
                      <CopyButton value={panUrl} label="网盘链接" />
                    </span>
                  ) : (
                    '暂无链接'
                  )}
                </dd>
              </div>
              <div>
                <dt>提取码</dt>
                <dd className="delivery-panel__link-row">
                  <span>{delivery.extractionCode || '无'}</span>
                  {delivery.extractionCode ? <CopyButton value={delivery.extractionCode} label="提取码" /> : null}
                </dd>
              </div>
              {typeof delivery.remainingOpenCount === 'number' ? (
                <div>
                  <dt>剩余查看次数</dt>
                  <dd>{delivery.remainingOpenCount}</dd>
                </div>
              ) : null}
              {delivery.expiresAt ? (
                <div>
                  <dt>有效期至</dt>
                  <dd>{formatDateTime(delivery.expiresAt)}</dd>
                </div>
              ) : null}
            </dl>
            <DeliveryNotice />
            <ResourceUsageNotice />
          </>
        )}
      </div>
    </div>
  );
}
