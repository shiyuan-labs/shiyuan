import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPopupAnnouncements, markNoticeRead } from '../../entities/order/api';
import { AnnouncementPopup } from './AnnouncementPopup';
import { hasNoticePopupOnly, setNoticePopupOnly } from './popupState';

vi.mock('../../entities/order/api', () => ({
  fetchPopupAnnouncements: vi.fn(),
  markNoticeRead: vi.fn(),
}));

vi.mock('../auth/authStore', () => ({
  NOTICE_REFRESH_EVENT: 'shiyuan:notice-refresh',
}));

const mockFetchPopupAnnouncements = vi.mocked(fetchPopupAnnouncements);
const mockMarkNoticeRead = vi.mocked(markNoticeRead);

function announcement(overrides: Record<string, unknown> = {}) {
  return {
    id: 100,
    title: '重要公告',
    content: '公告正文内容',
    summary: '公告摘要',
    read: false,
    kind: 'announcement' as const,
    isPopup: true,
    closeMode: 'dismissible' as const,
    confirmText: '我知道了',
    reopenPolicy: 'navigation' as const,
    ...overrides,
  };
}

describe('AnnouncementPopup', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    mockFetchPopupAnnouncements.mockResolvedValue([announcement()]);
    mockMarkNoticeRead.mockResolvedValue();
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    window.localStorage.clear();
    mockFetchPopupAnnouncements.mockReset();
    mockMarkNoticeRead.mockReset();
  });

  it('keeps a never-reopen announcement unread when dismissed', async () => {
    const user = userEvent.setup();
    mockFetchPopupAnnouncements.mockResolvedValue([announcement({ reopenPolicy: 'never' })]);
    render(<MemoryRouter><AnnouncementPopup /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: '重要公告' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: '关闭公告' })[0]);

    expect(screen.queryByRole('heading', { name: '重要公告' })).not.toBeInTheDocument();
    expect(mockMarkNoticeRead).not.toHaveBeenCalled();
  });

  it('marks a re-show popup read but keeps it eligible for popup-only reuse', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AnnouncementPopup /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: '重要公告' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: '关闭公告' })[0]);

    await waitFor(() => expect(mockMarkNoticeRead).toHaveBeenCalledWith(100));
    expect(hasNoticePopupOnly(100)).toBe(true);
    expect(screen.queryByRole('heading', { name: '重要公告' })).not.toBeInTheDocument();
  });

  it('shows an already-read announcement only when it has the popup-only marker', async () => {
    mockFetchPopupAnnouncements.mockResolvedValue([announcement({ read: true })]);
    const first = render(<MemoryRouter><AnnouncementPopup /></MemoryRouter>);
    await waitFor(() => expect(mockFetchPopupAnnouncements).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: '重要公告' })).not.toBeInTheDocument();
    first.unmount();

    setNoticePopupOnly(100);
    render(<MemoryRouter><AnnouncementPopup /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: '重要公告' })).toBeInTheDocument();
  });

  it('requires confirmation and marks the announcement read', async () => {
    const user = userEvent.setup();
    mockFetchPopupAnnouncements.mockResolvedValue([announcement({ closeMode: 'confirm', confirmText: '我已知晓' })]);
    render(<MemoryRouter><AnnouncementPopup /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: '重要公告' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '关闭公告' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '我已知晓' }));

    await waitFor(() => expect(mockMarkNoticeRead).toHaveBeenCalledWith(100));
    expect(hasNoticePopupOnly(100)).toBe(true);
    expect(screen.queryByRole('heading', { name: '重要公告' })).not.toBeInTheDocument();
  });

  it('keeps the re-show schedule after clicking confirm', async () => {
    const user = userEvent.setup();
    mockFetchPopupAnnouncements.mockResolvedValue([announcement({ closeMode: 'confirm', confirmText: '我已知晓', reopenPolicy: 'delay', reopenDelaySeconds: 1 })]);
    render(<MemoryRouter><AnnouncementPopup /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: '重要公告' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '我已知晓' }));
    await waitFor(() => expect(mockMarkNoticeRead).toHaveBeenCalledWith(100));
    expect(screen.queryByRole('heading', { name: '重要公告' })).not.toBeInTheDocument();

    expect(await screen.findByRole('heading', { name: '重要公告' }, { timeout: 3000 })).toBeInTheDocument();
  });

  it('re-shows a dismissed announcement after the configured delay', async () => {
    const user = userEvent.setup();
    mockFetchPopupAnnouncements.mockResolvedValue([announcement({ reopenPolicy: 'delay', reopenDelaySeconds: 1 })]);
    render(<MemoryRouter><AnnouncementPopup /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: '重要公告' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: '关闭公告' })[0]);
    expect(screen.queryByRole('heading', { name: '重要公告' })).not.toBeInTheDocument();

    expect(await screen.findByRole('heading', { name: '重要公告' }, { timeout: 3000 })).toBeInTheDocument();
  });
});
