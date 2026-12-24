import type { ReactNode } from 'react';
import './Tag.css';

type TagVariant = 'default' | 'consignment' | 'member';

type TagProps = {
  variant?: TagVariant;
  children: ReactNode;
  className?: string;
};

export function Tag({ variant = 'default', children, className = '' }: TagProps) {
  return <span className={`tag tag--${variant} ${className}`.trim()}>{children}</span>;
}
