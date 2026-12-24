import './VipBadge.css';

type VipBadgeProps = {
  className?: string;
};

export function VipBadge({ className = '' }: VipBadgeProps) {
  return (
    <span
      className={`vip-badge${className ? ` ${className}` : ''}`}
      aria-label="VIP 会员"
      title="VIP 会员"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4.2 8.4 8.4 11 12 5.2 15.6 11l4.2-2.6-1.7 9.1H5.9L4.2 8.4Z" />
        <path d="M6.2 19h11.6" />
      </svg>
      <span>VIP</span>
    </span>
  );
}
