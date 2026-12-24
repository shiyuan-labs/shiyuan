import type { HTMLAttributes, PropsWithChildren } from 'react';
import './ui.css';

type StatusTagVariant = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'member';

type StatusTagProps = PropsWithChildren<
  HTMLAttributes<HTMLSpanElement> & {
    variant?: StatusTagVariant;
  }
>;

export function StatusTag({ variant = 'default', children, className = '', ...props }: StatusTagProps) {
  return (
    <span className={`ui-status-tag ui-status-tag--${variant} ${className}`.trim()} {...props}>
      {children}
    </span>
  );
}
