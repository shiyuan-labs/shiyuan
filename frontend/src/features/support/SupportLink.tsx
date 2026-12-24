import type { ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { Icon, type IconName } from '../../shared/ui/Icon';
import './SupportLink.css';

type SupportLinkProps = {
  to: string;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
};

export function SupportLink({ to, children, className, ariaLabel }: SupportLinkProps) {
  const inRouter = useInRouterContext();
  const props = { className, 'aria-label': ariaLabel };
  return inRouter ? <Link to={to} {...props}>{children}</Link> : <a href={to} {...props}>{children}</a>;
}

type SupportEntityLinkProps = {
  to: string;
  kind: 'resource' | 'order';
  label: string;
  value: string;
};

export function SupportEntityLink({ to, kind, label, value }: SupportEntityLinkProps) {
  const icon: IconName = kind === 'resource' ? 'package' : 'receipt';
  return (
    <SupportLink
      to={to}
      className={`support-link support-link--${kind}`}
      ariaLabel={`查看${label}：${value}`}
    >
      <span className="support-link__icon" aria-hidden="true">
        <Icon name={icon} size={18} />
      </span>
      <span className="support-link__text">
        <span className="support-link__label">{label}</span>
        <strong className="support-link__value">{value}</strong>
      </span>
      <span className="support-link__action" aria-hidden="true">
        查看
        <Icon name="chevron-right" size={15} />
      </span>
    </SupportLink>
  );
}
