import type { HTMLAttributes, PropsWithChildren } from 'react';
import './ui.css';

type StickyActionBarProps = PropsWithChildren<HTMLAttributes<HTMLDivElement>>;

export function StickyActionBar({ children, className = '', ...props }: StickyActionBarProps) {
  return (
    <div className={`ui-sticky-action-bar ${className}`.trim()} {...props}>
      {children}
    </div>
  );
}
