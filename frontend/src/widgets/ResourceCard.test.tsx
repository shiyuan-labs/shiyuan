import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAccountSummary, type AccountSummary } from '../entities/account/api';
import { fetchMembershipPlans } from '../entities/membership/api';
import type { MembershipPlan } from '../entities/membership/types';
import { saveUserSession } from '../features/auth/authStore';
import { ResourceCard } from './ResourceCard';

vi.mock('../entities/membership/api', () => ({
  fetchMembershipPlans: vi.fn(),
}));

vi.mock('../entities/account/api', () => ({
  fetchAccountSummary: vi.fn(),
}));

const mockedFetchMembershipPlans = vi.mocked(fetchMembershipPlans);
const mockedFetchAccountSummary = vi.mocked(fetchAccountSummary);
const plans: MembershipPlan[] = [
  { id: 1, name: '体验VIP', slug: 'trial', durationDays: 7, price: 29, discountRate: 0.15, isLifetime: false },
  { id: 2, name: '包月VIP', slug: 'monthly', durationDays: 30, price: 89, discountRate: 0.25, isLifetime: false },
  { id: 3, name: '终身VIP', slug: 'lifetime', durationDays: 0, price: 399, discountRate: 0.4, isLifetime: true },
];

describe('ResourceCard', () => {
  beforeEach(() => {
    mockedFetchMembershipPlans.mockReset();
    mockedFetchMembershipPlans.mockResolvedValue(plans);
    mockedFetchAccountSummary.mockReset();
    mockedFetchAccountSummary.mockResolvedValue({
      membership: { active: true, planName: '包月VIP', isLifetime: false, discountRate: 0.25 },
    } as AccountSummary);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('links resource card to detail page', () => {
    render(
      <MemoryRouter>
        <ResourceCard resource={{ id: 1, slug: 'demo', title: '演示资源', price: 99 }} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /演示资源/ })).toHaveAttribute('href', '/resources/demo');
  });

  it('renders the provided cover image when one exists', () => {
    const { container } = render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 2,
            slug: 'cover-image-demo',
            title: '后端图片资源',
            price: 39,
            coverImage: 'https://cdn.example.test/backend-cover.jpg',
          }}
        />
      </MemoryRouter>,
    );

    expect(container.querySelector('.resource-cover')).toBeInTheDocument();
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://cdn.example.test/backend-cover.jpg');
    expect(screen.getAllByText('后端图片资源').length).toBeGreaterThan(0);
  });

  it('falls back to a typographic cover when no image is provided', () => {
    const { container } = render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 22,
            slug: 'fallback-cover-demo',
            title: '没有封面的资源',
            price: 59,
          }}
        />
      </MemoryRouter>,
    );

    expect(container.querySelector('.resource-cover')).toBeInTheDocument();
    expect(container.querySelector('img')).not.toBeInTheDocument();
    expect(screen.getAllByText('没有封面的资源').length).toBeGreaterThan(0);
  });

  it('shows sold, stock and compact view heat', () => {
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 3,
            slug: 'proof-demo',
            title: '有成交的资源',
            price: 199,
            sales: 264,
            inventoryAvailable: 735,
            views: 11907,
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('已售')).toBeInTheDocument();
    expect(screen.getByText('264')).toBeInTheDocument();
    expect(screen.getByText('热度')).toBeInTheDocument();
    expect(screen.getByText('1.2w')).toBeInTheDocument();
  });

  it('marks purchased resources as owned and shows heat', () => {
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 4,
            slug: 'owned-demo',
            title: '已购资源',
            price: 199,
            memberPrice: 149,
            purchased: true,
            views: 2500,
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('已购')).toBeInTheDocument();
    expect(screen.getByText('2.5k')).toBeInTheDocument();
    expect(screen.getByText('原价')).toBeInTheDocument();
    expect(screen.getByText('最低会员价')).toBeInTheDocument();
    expect(screen.getByText('199')).toBeInTheDocument();
    expect(screen.getByText('149')).toBeInTheDocument();
    expect(screen.queryByText('查看交付')).not.toBeInTheDocument();
  });

  it('shows original and member prices together', () => {
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 6,
            slug: 'dual-price-demo',
            title: '双价格资源',
            price: 199,
            memberPrice: 149,
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('原价')).toBeInTheDocument();
    expect(screen.getByText('最低会员价')).toBeInTheDocument();
    expect(screen.getByText('199')).toBeInTheDocument();
    expect(screen.getByText('149')).toBeInTheDocument();
  });

  it('marks a claimed VIP-free resource as claimed', () => {
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 5,
            slug: 'claimed-demo',
            title: '会员免费资源',
            price: 299,
            vipFree: true,
            purchased: true,
            views: 1500,
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('已领取')).toBeInTheDocument();
    expect(screen.getByText('原价')).toBeInTheDocument();
    expect(screen.getByText('最低会员价')).toBeInTheDocument();
    expect(screen.getByText('免费')).toBeInTheDocument();
    expect(screen.getByText('1.5k')).toBeInTheDocument();
  });

  it('shows the lowest member price and the tier tooltip for guests', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 7,
            slug: 'tier-price-demo',
            title: '档位价格资源',
            price: 390,
            memberPrice: 260,
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('最低会员价')).toBeInTheDocument();
    expect(screen.getByText('260')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '查看各档位会员价' }));

    const tooltip = await screen.findByRole('tooltip');
    expect(within(tooltip).getByText('体验VIP')).toBeInTheDocument();
    expect(within(tooltip).getByText('331 星币')).toBeInTheDocument();
    expect(within(tooltip).getByText('包月VIP')).toBeInTheDocument();
    expect(within(tooltip).getByText('292 星币')).toBeInTheDocument();
    expect(within(tooltip).getByText('终身VIP')).toBeInTheDocument();
    expect(within(tooltip).getByText('260 星币')).toBeInTheDocument();
    expect(within(tooltip).getByText('体验VIP').closest('.member-price-tier__row')).not.toHaveClass('is-current');
    expect(within(tooltip).getByText('终身VIP').closest('.member-price-tier__row')).not.toHaveClass('is-current');
  });

  it('shows only the current tier and marks it current for active members', async () => {
    const user = userEvent.setup();
    saveUserSession({ token: '', user: { id: 1, role: 'User', name: '会员用户', isVip: true } });
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 8,
            slug: 'member-price-demo',
            title: '会员价格资源',
            price: 390,
            memberPrice: 260,
            currentPrice: 292,
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('会员价')).toBeInTheDocument();
    expect(screen.getByText('292')).toBeInTheDocument();
    expect(screen.queryByText('最低会员价')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '查看各档位会员价' }));

    const tooltip = await screen.findByRole('tooltip');
    expect(within(tooltip).getByText('体验VIP')).toBeInTheDocument();
    expect(within(tooltip).getByText('331 星币')).toBeInTheDocument();
    expect(within(tooltip).getByText('包月VIP')).toBeInTheDocument();
    expect(within(tooltip).getByText('292 星币')).toBeInTheDocument();
    expect(within(tooltip).getByText('终身VIP')).toBeInTheDocument();
    expect(within(tooltip).getByText('260 星币')).toBeInTheDocument();
    expect(within(tooltip).getByText('包月VIP').closest('.member-price-tier__row')).toHaveClass('is-current');
    expect(within(tooltip).getByText('体验VIP').closest('.member-price-tier__row')).not.toHaveClass('is-current');
  });

  it('shows the lifetime member free label on the card', () => {
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 9,
            slug: 'lifetime-free-demo',
            title: '终身会员免费资源',
            price: 390,
            memberPrice: 260,
            vipIncluded: true,
            lifetimeMemberFree: true,
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('终身会员免费')).toBeInTheDocument();
  });

  it('closes the member price tooltip when the trigger is tapped again', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 10,
            slug: 'tooltip-toggle-demo',
            title: '会员价提示资源',
            price: 390,
            memberPrice: 260,
          }}
        />
      </MemoryRouter>,
    );

    const trigger = screen.getByRole('button', { name: '查看各档位会员价' });
    await user.click(trigger);
    expect(await screen.findByRole('tooltip')).toBeInTheDocument();

    await user.click(trigger);
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
  });

  it('shows the computed lowest member price when no member price is configured', async () => {
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 11,
            slug: 'computed-member-price-demo',
            title: '未配置会员价资源',
            price: 100,
          }}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('最低会员价')).toBeInTheDocument();
    expect(screen.getByText('60')).toBeInTheDocument();
  });

  it('does not mark a current tier for a signed-in non-member', async () => {
    const user = userEvent.setup();
    saveUserSession({ token: '', user: { id: 2, role: 'User', name: '普通用户' } });
    render(
      <MemoryRouter>
        <ResourceCard
          resource={{
            id: 12,
            slug: 'non-member-tooltip-demo',
            title: '普通用户查看会员价',
            price: 390,
            memberPrice: 260,
          }}
        />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: '查看各档位会员价' }));
    const tooltip = await screen.findByRole('tooltip');
    expect(within(tooltip).getByText('体验VIP').closest('.member-price-tier__row')).not.toHaveClass('is-current');
    expect(within(tooltip).getByText('终身VIP').closest('.member-price-tier__row')).not.toHaveClass('is-current');
  });
});
