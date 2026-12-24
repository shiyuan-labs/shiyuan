import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CopyButton } from './CopyButton';
import { copyText } from '../clipboard/copyText';

vi.mock('../clipboard/copyText', () => ({
  copyText: vi.fn(),
}));

describe('CopyButton', () => {
  afterEach(() => {
    cleanup();
    vi.mocked(copyText).mockReset();
  });

  it('shows a visible confirmation after copying', async () => {
    const user = userEvent.setup();
    vi.mocked(copyText).mockResolvedValue(true);

    render(<CopyButton value="https://pan.example.com/s/demo" label="网盘链接" />);
    await user.click(screen.getByRole('button', { name: '复制网盘链接' }));

    expect(copyText).toHaveBeenCalledWith('https://pan.example.com/s/demo');
    expect(screen.getByRole('status')).toHaveTextContent('已复制到粘贴板');
    expect(screen.getByRole('button', { name: '复制网盘链接' })).toHaveTextContent('已复制');
  });

  it('shows a failure message when copying fails', async () => {
    const user = userEvent.setup();
    vi.mocked(copyText).mockResolvedValue(false);

    render(<CopyButton value="ABC123" label="提取码" />);
    await user.click(screen.getByRole('button', { name: '复制提取码' }));

    expect(screen.getByRole('status')).toHaveTextContent('复制失败，请重试');
  });
});
