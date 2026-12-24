import { useState } from 'react';
import { Button } from '../../shared/ui/Button';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import './ResourceFilterSheet.css';

export type ResourceFilterSort =
  | 'latest'
  | 'sales'
  | 'views'
  | 'price'
  | 'popular'
  | 'price_asc'
  | 'price_desc'
  | 'relevance';

export type ResourceFilterCategory = {
  id: number | string;
  name: string;
  slug: string;
};

export type ResourceFilterValue = {
  sort: ResourceFilterSort;
  category?: string;
  keyword?: string;
  page?: number;
  minPrice?: number;
  maxPrice?: number;
  vipOnly?: boolean;
  inStock?: boolean;
};

type ResourceFilterSheetProps = {
  open: boolean;
  categories: ResourceFilterCategory[];
  value: ResourceFilterValue;
  onApply: (value: ResourceFilterValue) => void;
  onClose: () => void;
};

const SORT_OPTIONS: Array<{ value: ResourceFilterSort; label: string }> = [
  { value: 'relevance', label: '相关度优先' },
  { value: 'latest', label: '最新上架' },
  { value: 'sales', label: '销量优先' },
  { value: 'price_asc', label: '价格从低到高' },
];

const PRICE_RANGES: Array<{ label: string; minPrice?: number; maxPrice?: number }> = [
  { label: '全部价格' },
  { label: '0–50', minPrice: 0, maxPrice: 50 },
  { label: '50–100', minPrice: 50, maxPrice: 100 },
  { label: '100–200', minPrice: 100, maxPrice: 200 },
  { label: '200+', minPrice: 200 },
];

export function ResourceFilterSheet({
  open,
  categories,
  value,
  onApply,
  onClose,
}: ResourceFilterSheetProps) {
  if (!open) {
    return null;
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="筛选资源">
      <ResourceFilterSheetContent categories={categories} value={value} onApply={onApply} onClose={onClose} />
    </BottomSheet>
  );
}

type ResourceFilterSheetContentProps = Omit<ResourceFilterSheetProps, 'open'>;

function ResourceFilterSheetContent({
  categories,
  value,
  onApply,
  onClose,
}: ResourceFilterSheetContentProps) {
  const [selectedValue, setSelectedValue] = useState<ResourceFilterValue>(value);

  function selectSort(sort: ResourceFilterSort) {
    setSelectedValue((current) => ({ ...current, sort, page: 1 }));
  }

  function selectCategory(category?: string) {
    setSelectedValue((current) => ({ ...current, category, page: 1 }));
  }

  function selectPrice(range: (typeof PRICE_RANGES)[number]) {
    setSelectedValue((current) => ({ ...current, minPrice: range.minPrice, maxPrice: range.maxPrice, page: 1 }));
  }

  function toggleFlag(key: 'vipOnly' | 'inStock') {
    setSelectedValue((current) => ({ ...current, [key]: !current[key], page: 1 }));
  }

  function isPriceRangeActive(range: (typeof PRICE_RANGES)[number]) {
    return selectedValue.minPrice === range.minPrice && selectedValue.maxPrice === range.maxPrice;
  }

  function handleApply() {
    onApply(selectedValue);
  }

  return (
    <div className="resource-filter-sheet">
      <fieldset className="resource-filter-sheet__section">
        <legend className="resource-filter-sheet__legend">排序方式</legend>
        <div className="resource-filter-sheet__options" role="group" aria-label="排序方式">
          {SORT_OPTIONS.map((option) => (
            <label
              className={`resource-filter-sheet__chip${
                selectedValue.sort === option.value ? ' resource-filter-sheet__chip--active' : ''
              }`}
              key={option.value}
            >
              <input
                className="resource-filter-sheet__input"
                type="radio"
                name="resource-filter-sort"
                value={option.value}
                checked={selectedValue.sort === option.value}
                onChange={() => selectSort(option.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {categories.length > 0 ? (
        <fieldset className="resource-filter-sheet__section">
          <legend className="resource-filter-sheet__legend">资源分类</legend>
          <div className="resource-filter-sheet__options" role="group" aria-label="资源分类">
            <label
              className={`resource-filter-sheet__chip${
                !selectedValue.category ? ' resource-filter-sheet__chip--active' : ''
              }`}
            >
              <input
                className="resource-filter-sheet__input"
                type="radio"
                name="resource-filter-category"
                checked={!selectedValue.category}
                onChange={() => selectCategory(undefined)}
              />
              <span>全部分类</span>
            </label>
            {categories.map((category) => (
              <label
                className={`resource-filter-sheet__chip${
                  selectedValue.category === category.slug ? ' resource-filter-sheet__chip--active' : ''
                }`}
                key={category.id}
              >
                <input
                  className="resource-filter-sheet__input"
                  type="radio"
                  name="resource-filter-category"
                  value={category.slug}
                  checked={selectedValue.category === category.slug}
                  onChange={() => selectCategory(category.slug)}
                />
                <span>{category.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <fieldset className="resource-filter-sheet__section">
        <legend className="resource-filter-sheet__legend">价格区间</legend>
        <div className="resource-filter-sheet__options" role="group" aria-label="价格区间">
          {PRICE_RANGES.map((range) => (
            <label
              className={`resource-filter-sheet__chip${isPriceRangeActive(range) ? ' resource-filter-sheet__chip--active' : ''}`}
              key={range.label}
            >
              <input
                className="resource-filter-sheet__input"
                type="radio"
                name="resource-filter-price"
                checked={isPriceRangeActive(range)}
                onChange={() => selectPrice(range)}
              />
              <span>{range.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="resource-filter-sheet__section">
        <legend className="resource-filter-sheet__legend">交付偏好</legend>
        <div className="resource-filter-sheet__options" role="group" aria-label="交付偏好">
          <label className={`resource-filter-sheet__chip${selectedValue.vipOnly ? ' resource-filter-sheet__chip--active' : ''}`}>
            <input className="resource-filter-sheet__input" type="checkbox" checked={Boolean(selectedValue.vipOnly)} onChange={() => toggleFlag('vipOnly')} />
            <span>会员权益资源</span>
          </label>
          <label className={`resource-filter-sheet__chip${selectedValue.inStock ? ' resource-filter-sheet__chip--active' : ''}`}>
            <input className="resource-filter-sheet__input" type="checkbox" checked={Boolean(selectedValue.inStock)} onChange={() => toggleFlag('inStock')} />
            <span>仅有库存</span>
          </label>
        </div>
      </fieldset>

      <div className="resource-filter-sheet__actions">
        <Button type="button" variant="secondary" onClick={onClose}>
          取消
        </Button>
        <Button type="button" onClick={handleApply}>
          应用筛选
        </Button>
      </div>
    </div>
  );
}
