import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LinkPicker } from './LinkPicker';

describe('LinkPicker', () => {
  afterEach(() => cleanup());

  it('selects a known in-site page', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<LinkPicker value="/resources" onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /选择/ }));
    const dialog = await screen.findByRole('dialog');
    const target = within(dialog).getByText('会员中心').closest('button');
    expect(target).toBeTruthy();
    await user.click(target!);

    expect(onChange).toHaveBeenCalledWith('/vip');
  });

  it('fills an external https link', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<LinkPicker value="" onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /选择/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('tab', { name: '外链' }));
    await user.type(within(dialog).getByPlaceholderText('https://example.com/landing'), 'https://example.com/promo');
    await user.click(within(dialog).getByRole('button', { name: '使用外链' }));

    expect(onChange).toHaveBeenCalledWith('https://example.com/promo');
  });
});
