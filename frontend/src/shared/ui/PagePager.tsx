import { Icon } from './Icon';
import './PagePager.css';

type PagePagerProps = {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  ariaLabel: string;
  className?: string;
};

export function PagePager({ page, pageCount, onPageChange, ariaLabel, className = '' }: PagePagerProps) {
  if (pageCount <= 1) return null;

  return (
    <nav className={`catalog-pager ${className}`.trim()} aria-label={ariaLabel}>
      <button type="button" disabled={page <= 1} onClick={() => onPageChange(1)}>
        首页
      </button>
      <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        <Icon name="chevron-left" size={16} />
        上一页
      </button>
      <span>
        {page} / {pageCount}
      </span>
      <button type="button" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
        下一页
        <Icon name="chevron-right" size={16} />
      </button>
      <button type="button" disabled={page >= pageCount} onClick={() => onPageChange(pageCount)}>
        末页
      </button>
    </nav>
  );
}
