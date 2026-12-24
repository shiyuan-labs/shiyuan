import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StarRechargePage from './StarRechargePage';
import { calculateRechargeStars } from '../entities/recharge/rates';
import { createRechargeOrder, fetchRechargeCatalog } from '../entities/recharge/api';
import { clearUserSession, saveUserSession } from '../features/auth/authStore';
import type { RechargeCatalog } from '../entities/recharge/types';

vi.mock('../entities/recharge/api', () => ({
  fetchRechargeCatalog: vi.fn(),
  createRechargeOrder: vi.fn(),
}));

const mockedFetchCatalog = vi.mocked(fetchRechargeCatalog);
const mockedCreateOrder = vi.mocked(createRechargeOrder);

const catalog: RechargeCatalog = {
  enabled: true,
  message: '',
  starsPerCny: 1,
  packages: [
    {
      id: 10,
      name: '10 元',
      payAmountCny: 10,
      baseStars: 10,
      bonusStars: 0,
      totalStars: 10,
      bonusResources: [],
      bonusMembership: null,
      sortOrder: 10,
    },
    {
      id: 100,
      name: '100 元',
      description: '充值 100 元，到账 112 星币',
      badge: '推荐',
      payAmountCny: 100,
      baseStars: 100,
      bonusStars: 12,
      totalStars: 112,
      bonusResources: [{ id: 7, title: '会员素材包', slug: 'member-pack' }],
      bonusMembership: { planId: 2, name: '包月VIP', days: 30, isLifetime: false },
      sortOrder: 20,
    },
  ],
};

describe('StarRechargePage', () => {
  beforeEach(() => {
    mockedFetchCatalog.mockReset();
    mockedCreateOrder.mockReset();
    mockedFetchCatalog.mockResolvedValue(catalog);
    mockedCreateOrder.mockResolvedValue({
      orderNo: 'RC-001',
      type: 'Recharge',
      title: '星币充值：10 元',
      payableAmount: 10,
      createdAt: '2026-11-09T00:00:00Z',
    });
    saveUserSession({ token: 'token', user: { id: 1, role: 'User', name: '充值用户' } });
  });

  afterEach(() => {
    cleanup();
    clearUserSession();
  });

  function renderPage() {
    return render(
      <MemoryRouter>
        <StarRechargePage />
      </MemoryRouter>,
    );
  }

  it('uses the 1:1 CNY ratio and renders configured packages', async () => {
    renderPage();

    expect(await screen.findByText('1 CNY = 1 星币')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /10 元/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /100 元/ })).toBeInTheDocument();
    expect(screen.getByText('到账 112 星币')).toBeInTheDocument();
    expect(screen.getByText(/赠资源：会员素材包/)).toBeInTheDocument();
    expect(screen.getByText(/赠会员：包月VIP/)).toBeInTheDocument();
  });

  it('creates a recharge order for the selected package', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: /100 元/ }));
    await user.click(screen.getByRole('button', { name: '确认充值' }));

    await waitFor(() => expect(mockedCreateOrder).toHaveBeenCalledWith(100));
  });

  it('shows the maintenance state and hides package selection when no external channel is enabled', async () => {
    mockedFetchCatalog.mockResolvedValueOnce({ ...catalog, enabled: false, message: '充值通道维护中，暂时无法充值' });
    renderPage();

    expect(await screen.findByRole('heading', { name: '充值通道维护中' })).toBeInTheDocument();
    expect(screen.getByText('充值通道维护中，暂时无法充值')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '确认充值' })).not.toBeInTheDocument();
  });

  it('converts USD JPY and EUR amounts at the new scale', () => {
    expect(calculateRechargeStars(10, 'USD')).toBe(72);
    expect(calculateRechargeStars(1000, 'JPY')).toBe(48);
    expect(calculateRechargeStars(10, 'EUR')).toBe(78);
  });
});
