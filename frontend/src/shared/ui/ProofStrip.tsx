import { formatCompactCount } from '../format/count';
import './ProofStrip.css';

type ProofStripProps = {
  sales?: number | null;
  stock?: number | null;
  views?: number | null;
  delivery?: string;
  showHeat?: boolean;
  bordered?: boolean;
  compact?: boolean;
  className?: string;
};

const countFormat = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 0,
});

function count(value?: number | null) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return '—';
  }
  return countFormat.format(value);
}

export function ProofStrip({
  sales,
  stock,
  views,
  delivery = '网盘交付',
  showHeat = false,
  bordered = false,
  compact = false,
  className = '',
}: ProofStripProps) {
  const stockValue = stock === 0 ? '售罄' : count(stock);

  return (
    <dl
      className={[
        'proof-strip',
        bordered ? 'proof-strip--bordered' : '',
        compact ? 'proof-strip--compact' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="proof-strip__item">
        <dt>已售</dt>
        <dd>{count(sales)}</dd>
      </div>
      <div className="proof-strip__item">
        <dt>库存</dt>
        <dd>{stockValue}</dd>
      </div>
      <div className="proof-strip__item">
        <dt>{showHeat ? '热度' : '交付'}</dt>
        <dd>{showHeat ? formatCompactCount(views) : delivery}</dd>
      </div>
    </dl>
  );
}
