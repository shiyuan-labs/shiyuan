import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchNoticeCenter, markAllNoticesRead, markNoticeRead } from '../../entities/order/api';
import { NOTICE_REFRESH_EVENT } from '../auth/authStore';
import { NoticePopup } from './NoticePopup';
import { hasNoticePopupOnly, setNoticePopupOnly } from './popupState';

vi.mock('../../entities/order/api', () => ({
  fetchNoticeCenter: vi.fn(),
  markNoticeRead: vi.fn(),
  markAllNoticesRead: vi.fn(),
}));

vi.mock('../auth/authStore', () => ({
  NOTICE_REFRESH_EVENT: 'shiyuan:notice-refresh',
  getUserSession: () => ({ token: 'admin-token', user: { id: 1, name: '站长', role: 'User' } }),
}));

describe('NoticePopup', () => {
  beforeEach(() => {
    vi.mocked(fetchNoticeCenter).mockResolvedValue({
      isAdmin: true,
      unreadCount: 2,
      items: [
        { id: 1, title: '工单有新回复', content: '回复内容', read: false },
        { id: 2, title: '退款状态更新', content: '退款已通过', read: false },
      ],
    });
    vi.mocked(markNoticeRead).mockResolvedValue();
    vi.mocked(markAllNoticesRead).mockResolvedValue();
  });

  afterEach(() => {
    cleanup();
    vi.mocked(fetchNoticeCenter).mockReset();
    vi.mocked(markNoticeRead).mockReset();
    vi.mocked(markAllNoticesRead).mockReset();
  });

  it('marks a single notice read and dispatches a badge refresh event', async () => {
    const user = userEvent.setup();
    const refresh = vi.fn();
    window.addEventListener(NOTICE_REFRESH_EVENT, refresh);
    render(<MemoryRouter><NoticePopup open onClose={vi.fn()} /></MemoryRouter>);

    await user.click(await screen.findByRole('button', { name: '未读系统消息：工单有新回复' }));

    expect(markNoticeRead).toHaveBeenCalledWith(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText('工单有新回复')).toBeInTheDocument();
    window.removeEventListener(NOTICE_REFRESH_EVENT, refresh);
  });

  it('splits system messages and announcements into separate tabs', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchNoticeCenter).mockResolvedValue({
      isAdmin: true,
      unreadCount: 2,
      items: [
        { id: 1, title: '系统消息一', content: '系统消息内容', read: false, kind: 'system' },
        { id: 2, title: '公告一', content: '公告内容', read: false, kind: 'announcement' },
      ],
    });
    render(<MemoryRouter><NoticePopup open onClose={vi.fn()} /></MemoryRouter>);

    expect(await screen.findByText('系统消息一')).toBeInTheDocument();
    expect(screen.queryByText('公告一')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /公告/ }));
    expect(screen.getByText('公告一')).toBeInTheDocument();
    expect(screen.queryByText('系统消息一')).not.toBeInTheDocument();

    setNoticePopupOnly(2);
    await user.click(screen.getByText('公告一'));
    await waitFor(() => expect(hasNoticePopupOnly(2)).toBe(true));
  });

  it('marks every notice read and dispatches a badge refresh event', async () => {
    const user = userEvent.setup();
    const refresh = vi.fn();
    window.addEventListener(NOTICE_REFRESH_EVENT, refresh);
    render(<MemoryRouter><NoticePopup open onClose={vi.fn()} /></MemoryRouter>);

    await user.click(await screen.findByRole('button', { name: '全部已读' }));

    await waitFor(() => expect(markAllNoticesRead).toHaveBeenCalledTimes(1));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: '全部已读' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '工单有新回复' })).toBeInTheDocument();
    window.removeEventListener(NOTICE_REFRESH_EVENT, refresh);
  });

  it('separates admin tasks and shows processing status, handler, result and admin link', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchNoticeCenter).mockResolvedValue({
      isAdmin: true,
      unreadCount: 2,
      items: [
      {
        id: 3,
        title: '新的解封申请',
        content: '用户提交了解封申请，请前往后台审核。',
        read: false,
        kind: 'system',
        targetScope: 'Admin',
        processingStatus: 'Pending',
        linkUrl: '/unban-appeals',
      },
      {
        id: 4,
        title: '解封申请已处理',
        content: '后台已完成审核。',
        read: false,
        kind: 'system',
        targetScope: 'Admin',
        processingStatus: 'Processed',
        processedBy: '站长',
        processResult: '已通过：身份核验完成',
        processedAt: '2026-11-02T09:00:00Z',
        linkUrl: 'http://127.0.0.1:8082/unban-appeals',
      },
      ],
    });
    render(<MemoryRouter><NoticePopup open onClose={vi.fn()} /></MemoryRouter>);

    await user.click(await screen.findByRole('tab', { name: /后台管理/ }));
    expect(screen.getByText('新的解封申请')).toBeInTheDocument();
    expect(screen.getByText('未处理')).toBeInTheDocument();
    expect(screen.getByText('已处理')).toBeInTheDocument();

    await user.click(screen.getByText('新的解封申请'));
    expect(screen.getByText('待分配')).toBeInTheDocument();
    expect(screen.getByText('等待后台处理')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /前往后台处理/ });
    expect(link).toHaveAttribute('href', 'http://localhost:8082/unban-appeals');
  });

});
