import type { HTMLAttributes, PropsWithChildren } from 'react';
import './ui.css';

type CardProps = PropsWithChildren<
  HTMLAttributes<HTMLDivElement> & {
    as?: 'div' | 'article';
  }
>;

export function Card({ as: Component = 'div', children, className = '', ...props }: CardProps) {
  return (
    <Component className={`ui-card ${className}`.trim()} {...props}>
      {children}
    </Component>
  );
}
