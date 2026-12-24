import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GroupBuyPage from './GroupBuyPage';
import * as groupBuyApi from '../entities/groupBuy/api';
import * as accountApi from '../entities/account/api';

vi.mock('../entities/groupBuy/api', () => ({
  fetchGroupBuyDetail: vi.fn(),
  createGroupBuyTeam: vi.fn(),
  joinGroupBuyTeam: vi.fn(),
}));

vi.mock('../entities/account/api', () => ({
  fetchAccountSummary: vi.fn(),
}));

vi.mock('../features/auth/authStore', () => ({
  hasUserSession: () => true,
  getUserSession: () => null,
  USER_SESSION_CHANGED_EVENT: 'shiyuan:user-session-changed',
}));

const mockedFetchDetail = vi.mocked(groupBuyApi.fetchGroupBuyDetail);
const mockedCreate = vi.mocked(groupBuyApi.createGroupBuyTeam);
const mockedAccount = vi.mocked(accountApi.fetchAccountSummary);

describe('GroupBuyPage', () => {
  beforeEach(() => {
    mockedFetchDetail.mockResolvedValue({
      campaign: {
        id: 1,
        title: '三人成团 · 建站资源包',
        slug: 'group-buy',
        summary: '三人成团更划算',
        activityType: 'GroupBuy',
        groupSize: 3,
        groupPrice: 99,
        groupExpireHours: 24,
        targetResourceId: 1,
      },
      resource: {
        id: 1,
        slug: 'resource-1',
        title: '星尘武侠手游整站方案',
        summary: '完整源码与部署文档',
        price: 199,
      },
      teams: [
        { id: 9, leaderName: '拾源用户', joinedCount: 1, requiredSize: 3, remaining: 2, expiresAt: '2026-12-31T00:00:00Z' },
      ],
      joinedTeamId: null,
      serverTime: '2026-11-01T00:00:00Z',
    });
    mockedAccount.mockResolvedValue({
      profile: { id: 1, name: '用户' },
      stats: { orders: 0, favorites: 0, messages: 0 },
      wallet: { starBalance: 888 },
    });
    mockedCreate.mockResolvedValue({
      teamId: 10,
      paid: true,
      completed: false,
      remaining: 2,
      expiresAt: '2026-12-31T00:00:00Z',
      walletBalance: 789,
    });
  });

  it('prompts that the resource is already owned and disables group actions', async () => {
    mockedFetchDetail.mockResolvedValueOnce({
      campaign: {
        id: 1,
        title: '三人成团 · 建站资源包',
        slug: 'group-buy',
        summary: '三人成团更划算',
        activityType: 'GroupBuy',
        groupSize: 3,
        groupPrice: 99,
        groupExpireHours: 24,
        targetResourceId: 1,
      },
      resource: { id: 1, slug: 'resource-1', title: '星尘武侠手游整站方案', summary: '完整源码', price: 199 },
      teams: [{ id: 9, leaderName: '拾源用户', joinedCount: 1, requiredSize: 3, remaining: 2, expiresAt: '2026-12-31T00:00:00Z' }],
      joinedTeamId: null,
      ownedResource: true,
      serverTime: '2026-11-01T00:00:00Z',
    });

    render(
      <MemoryRouter initialEntries={['/activities/group-buy']}>
        <Routes><Route path="/activities/:slug" element={<GroupBuyPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('你已拥有该资源')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '发起拼团' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '已拥有' })).toBeDisabled();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows group price, open teams and completes a group start', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/activities/group-buy']}>
        <Routes><Route path="/activities/:slug" element={<GroupBuyPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: '三人成团 · 建站资源包' })).toBeInTheDocument();
    expect(screen.getAllByText(/99 星币/).length).toBeGreaterThan(0);
    expect(screen.getByText('还差 2 人')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '发起拼团' }));
    expect(await screen.findByText(/当前余额：888 星币/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /确认支付 99 星币/ }));
    await waitFor(() => expect(mockedCreate).toHaveBeenCalledWith('group-buy', 1));
    expect(await screen.findByText('参团成功')).toBeInTheDocument();
  });
});
