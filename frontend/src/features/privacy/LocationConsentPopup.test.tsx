import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocationConsentDialog } from './LocationConsentPopup';

describe('LocationConsentDialog', () => {
  afterEach(() => {
    cleanup();
  });

  it('requires an explicit accept or reject choice', async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    const onReject = vi.fn();

    render(<LocationConsentDialog open onAccept={onAccept} onReject={onReject} />);

    expect(screen.getByRole('dialog', { name: '位置信息授权' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /关闭/ })).not.toBeInTheDocument();
    expect(screen.getByText(/不会向第三方泄露/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '拒绝并继续下单' }));
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onAccept).not.toHaveBeenCalled();
  });

  it('calls accept without closing the order flow itself', async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    const onReject = vi.fn();

    render(<LocationConsentDialog open onAccept={onAccept} onReject={onReject} />);
    await user.click(screen.getByRole('button', { name: '同意并继续' }));

    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onReject).not.toHaveBeenCalled();
  });

  it('renders nothing when closed', () => {
    render(<LocationConsentDialog open={false} onAccept={vi.fn()} onReject={vi.fn()} />);
    expect(screen.queryByRole('dialog', { name: '位置信息授权' })).not.toBeInTheDocument();
  });
});
