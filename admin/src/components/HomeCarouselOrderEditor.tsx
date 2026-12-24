import { App, Button, Empty, Spin, Tag, Typography } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminHomeCarouselItem, AdminHomeCarouselResponse } from '../api/types';
import './HomeCarouselOrderEditor.css';

type HomeCarouselOrderEditorProps = {
  currentType?: 'banner' | 'bundle';
  currentId?: number;
  onCurrentOrderChange?: (order: number) => void;
};

export function HomeCarouselOrderEditor({ currentType, currentId, onCurrentOrderChange }: HomeCarouselOrderEditorProps) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [items, setItems] = useState<AdminHomeCarouselItem[]>([]);
  const query = useQuery({
    queryKey: ['admin-home-carousel'],
    queryFn: () => apiRequest<AdminHomeCarouselResponse>('/admin/home-carousel'),
  });

  useEffect(() => {
    if (query.data?.items) setItems(query.data.items);
  }, [query.data]);

  const reorder = useMutation({
    mutationFn: (nextItems: AdminHomeCarouselItem[]) => apiRequest<AdminHomeCarouselResponse>('/admin/home-carousel/order', {
      method: 'PUT',
      body: JSON.stringify({ items: nextItems.map((item) => ({ type: item.type, id: item.id })) }),
    }),
    onSuccess: async (data) => {
      setItems(data.items);
      const current = currentType && currentId
        ? data.items.find((item) => item.type === currentType && item.id === currentId)
        : undefined;
      if (current) onCurrentOrderChange?.(current.sortOrder);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-banners'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-bundles'] }),
      ]);
    },
    onError: (error: Error) => {
      message.error(error.message);
      if (query.data?.items) setItems(query.data.items);
    },
  });

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= items.length || reorder.isPending) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
    reorder.mutate(next);
  }

  return (
    <section className="home-carousel-order">
      <div className="home-carousel-order__head">
        <div>
          <Typography.Text strong>编辑精选当前排序</Typography.Text>
          <Typography.Text type="secondary">共 {items.length} 项，公开首页按这里的顺序展示。</Typography.Text>
        </div>
        <Typography.Text type="secondary">轮播图与组合包统一排序</Typography.Text>
      </div>
      {query.isLoading ? <div className="home-carousel-order__loading"><Spin size="small" /></div> : null}
      {!query.isLoading && items.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无编辑精选内容" /> : null}
      <div className="home-carousel-order__list">
        {items.map((item, index) => {
          const current = item.type === currentType && item.id === currentId;
          return (
            <div key={`${item.type}-${item.id}`} className={`home-carousel-order__item${current ? ' home-carousel-order__item--current' : ''}`}>
              <span className="home-carousel-order__index">{index + 1}</span>
              <span className="home-carousel-order__thumb">
                {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <span>{item.type === 'banner' ? '图' : '包'}</span>}
              </span>
              <span className="home-carousel-order__copy">
                <strong>{item.title}</strong>
                <small>{item.type === 'banner' ? '轮播图' : '组合包'}{item.subtitle ? ` · ${item.subtitle}` : ''}</small>
              </span>
              {item.isActive === false ? <Tag>停用</Tag> : null}
              {current ? <Tag color="blue">当前</Tag> : null}
              <span className="home-carousel-order__actions">
                <Button size="small" disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)}>上移</Button>
                <Button size="small" disabled={index === items.length - 1 || reorder.isPending} onClick={() => move(index, 1)}>下移</Button>
              </span>
            </div>
          );
        })}
      </div>
      <Typography.Text type="secondary">用上移/下移快速调整；轮播图和组合包的排序会立即保存。</Typography.Text>
    </section>
  );
}
