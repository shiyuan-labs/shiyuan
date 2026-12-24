import { useMemo, useState } from 'react';
import type { UserOrder } from '../../entities/order/types';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { Icon } from '../../shared/ui/Icon';
import { formatStarAmount } from '../../shared/format/stars';
import './ResourceOrderPicker.css';

type ResourceOrderPickerProps = {
  id: string;
  label: string;
  orders: UserOrder[];
  value: string;
  onChange: (orderNo: string) => void;
  allowClear?: boolean;
  placeholder?: string;
};

export function ResourceOrderPicker({
  id,
  label,
  orders,
  value,
  onChange,
  allowClear = false,
  placeholder = '选择资源或订单',
}: ResourceOrderPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const paidOrders = useMemo(() => orders.filter((order) => order.status === 'Paid'), [orders]);
  const selected = paidOrders.find((order) => order.orderNo === value);
  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return paidOrders;
    return paidOrders.filter((order) => {
      const resourceText = (order.resources ?? []).map((resource) => resource.title).join(' ');
      return [order.title, order.orderNo, order.resourceSlug, resourceText].some((text) => text?.toLowerCase().includes(keyword));
    });
  }, [paidOrders, query]);

  function choose(orderNo: string) {
    onChange(orderNo);
    setOpen(false);
    setQuery('');
  }

  return (
    <div className="resource-order-picker">
      <label htmlFor={id}>{label}</label>
      <button
        id={id}
        type="button"
        className="resource-order-picker__trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => { setOpen(true); setQuery(''); }}
      >
        <span className={selected ? 'resource-order-picker__value' : 'resource-order-picker__placeholder'}>
          {selected ? selected.title : placeholder}
        </span>
        {selected ? <small>{selected.orderNo}</small> : null}
        <Icon name="chevron-down" size={16} />
      </button>

      <BottomSheet open={open} onClose={() => setOpen(false)} title="选择资源" showClose full>
        <div className="resource-order-picker__sheet">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索资源名称或订单号"
            aria-label="搜索资源或订单号"
            autoFocus
          />
          {allowClear ? (
            <button type="button" className="resource-order-picker__clear" onClick={() => choose('')}>
              不关联订单
            </button>
          ) : null}
          <div className="resource-order-picker__list" role="listbox" aria-label="已购资源">
            {filtered.length === 0 ? (
              <p className="resource-order-picker__empty">{paidOrders.length === 0 ? '暂无可关联的已支付订单' : '没有匹配的资源'}</p>
            ) : filtered.map((order) => (
              <button
                key={order.orderNo}
                type="button"
                role="option"
                aria-selected={order.orderNo === value}
                className={`resource-order-picker__option${order.orderNo === value ? ' resource-order-picker__option--selected' : ''}`}
                onClick={() => choose(order.orderNo)}
              >
                <span className="resource-order-picker__option-title">{order.title}</span>
                <span className="resource-order-picker__option-meta">
                  {order.orderNo}
                  {typeof order.amount === 'number' ? ` · ${formatStarAmount(order.amount)} 星币` : ''}
                </span>
              </button>
            ))}
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
