import { formatStarAmount } from '../format/stars';
import './Price.css';

type PriceSize = 'sm' | 'md' | 'lg';

type PriceProps = {
  amount?: number | null;
  size?: PriceSize;
  unit?: boolean;
  className?: string;
};

export function Price({ amount, size = 'md', unit = true, className = '' }: PriceProps) {
  return (
    <span className={`price price--${size} ${className}`.trim()}>
      <span className="price__value">{formatStarAmount(amount)}</span>
      {unit ? <span className="price__unit">星币</span> : null}
    </span>
  );
}
