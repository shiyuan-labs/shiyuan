import type { ReactNode } from 'react';
import './LazyMasonryList.css';

type LazyMasonryListProps<T> = {
  items: T[];
  getKey: (item: T, index: number) => string | number;
  renderItem: (item: T, index: number) => ReactNode;
  empty?: ReactNode;
  className?: string;
  variant?: 'grid' | 'list';
};

export function LazyMasonryList<T>({
  items,
  getKey,
  renderItem,
  empty,
  className,
  variant = 'grid',
}: LazyMasonryListProps<T>) {
  if (items.length === 0) {
    return empty ? <div className="lazy-masonry-list__empty">{empty}</div> : null;
  }

  const classes = ['lazy-masonry-list', `lazy-masonry-list--${variant}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <ul className={classes} aria-label="资源列表">
      {items.map((item, index) => (
        <li className="lazy-masonry-list__item" key={getKey(item, index)}>
          {renderItem(item, index)}
        </li>
      ))}
    </ul>
  );
}
