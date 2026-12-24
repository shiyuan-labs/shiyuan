import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NoticeList } from './NoticeList';

describe('NoticeList', () => {
  afterEach(() => cleanup());

  it('renders unread notices and marks a notice read', async () => {
    const user = userEvent.setup();
    const onMarkRead = vi.fn().mockResolvedValue(undefined);

    render(
      <NoticeList
        notices={[
          { id: 10, title: '订单支付提醒', content: '你有一笔订单待支付', read: false, createdAt: '2026-05-21' },
          { id: 11, title: '交付通知', content: '资源已交付', read: true },
        ]}
        onMarkRead={onMarkRead}
      />,
    );

    expect(screen.getByRole('list', { name: '消息列表' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('未读')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '标记已读 订单支付提醒' }));

    expect(onMarkRead).toHaveBeenCalledWith(10);
    await waitFor(() => expect(screen.getAllByText('已读')).toHaveLength(2));
    expect(screen.queryByRole('button', { name: '标记已读 订单支付提醒' })).not.toBeInTheDocument();
  });

  it('syncs local notices when parent props change', async () => {
    const { rerender } = render(
      <NoticeList notices={[{ id: 10, title: '订单支付提醒', content: '你有一笔订单待支付', read: false }]} onMarkRead={vi.fn()} />,
    );

    expect(screen.getByText('未读')).toBeInTheDocument();

    rerender(<NoticeList notices={[{ id: 10, title: '订单支付提醒', content: '你有一笔订单待支付', read: true }]} onMarkRead={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('已读')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '标记已读 订单支付提醒' })).not.toBeInTheDocument();
  });
});
