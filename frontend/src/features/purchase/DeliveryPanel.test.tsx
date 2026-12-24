import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { DeliveryPanel } from './DeliveryPanel';
import type { ResourceDelivery } from './orderApi';

const mockDelivery: ResourceDelivery = {
  panUrl: 'https://pan.example.com/s/abc',
  extractionCode: '1234',
  remainingOpenCount: 3,
  expiresAt: '2026-12-31',
};

describe('DeliveryPanel', () => {
  afterEach(() => {
    cleanup();
    document.body.classList.remove('delivery-scroll-lock');
  });
  it('renders as a dialog with resource delivery info name', async () => {
    render(<MemoryRouter><DeliveryPanel delivery={mockDelivery} open={true} onClose={() => {}} /></MemoryRouter>);

    const dialog = screen.getByRole('dialog', { name: '资源交付信息' });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent('交付凭证使用提醒');
    expect(dialog).toHaveTextContent('请先转存到自己的网盘');
    expect(dialog).toHaveTextContent('资源使用提醒');
    expect(dialog).toHaveTextContent('24 小时内删除');
  });

  it('does not render when open is false', () => {
    render(<MemoryRouter><DeliveryPanel delivery={mockDelivery} open={false} onClose={() => {}} /></MemoryRouter>);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('adds body scroll lock class when open and removes on close', () => {
    const { rerender } = render(<MemoryRouter><DeliveryPanel delivery={mockDelivery} open={true} onClose={() => {}} /></MemoryRouter>);

    expect(document.body.classList.contains('delivery-scroll-lock')).toBe(true);

    rerender(<MemoryRouter><DeliveryPanel delivery={mockDelivery} open={false} onClose={() => {}} /></MemoryRouter>);

    expect(document.body.classList.contains('delivery-scroll-lock')).toBe(false);
  });

  it('calls onClose when close button is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<MemoryRouter><DeliveryPanel delivery={mockDelivery} open={true} onClose={onClose} /></MemoryRouter>);

    await user.click(screen.getByRole('button', { name: /关闭/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
