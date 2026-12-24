import { useDeliveryPageConfig } from '../../entities/pageConfig/pageConfigHooks';
import './ResourceUsageNotice.css';

type DeliveryNoticeProps = {
  className?: string;
};

/**
 * Operator-editable reminder shown on the delivery credential screen.
 * The copy is managed in Admin -> 页面文案 -> 交付凭证.
 */
export function DeliveryNotice({ className = '' }: DeliveryNoticeProps) {
  const config = useDeliveryPageConfig();
  const title = config.noticeTitle.trim();
  const paragraphs = config.noticeContent
    .split(/\r?\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  if (!title && paragraphs.length === 0) {
    return null;
  }

  return (
    <section
      className={`resource-usage-notice delivery-notice${className ? ` ${className}` : ''}`}
      aria-label={title || '交付凭证提醒'}
    >
      {title ? <strong>{title}</strong> : null}
      {paragraphs.map((paragraph, index) => (
        <p key={`${index}-${paragraph.slice(0, 12)}`}>{paragraph}</p>
      ))}
    </section>
  );
}
