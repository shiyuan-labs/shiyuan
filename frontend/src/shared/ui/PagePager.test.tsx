import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PagePager } from './PagePager';

describe('PagePager', () => {
  afterEach(cleanup);

  it('supports first and last page jumps', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<PagePager page={3} pageCount={8} onPageChange={onPageChange} ariaLabel="测试分页" />);

    await user.click(screen.getByRole('button', { name: '首页' }));
    expect(onPageChange).toHaveBeenLastCalledWith(1);

    await user.click(screen.getByRole('button', { name: '末页' }));
    expect(onPageChange).toHaveBeenLastCalledWith(8);
  });

  it('disables first and previous on page one, next and last on the final page', () => {
    const { rerender } = render(<PagePager page={1} pageCount={3} onPageChange={() => {}} ariaLabel="第一页" />);
    expect(screen.getByRole('button', { name: '首页' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '上一页' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '下一页' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '末页' })).toBeEnabled();

    rerender(<PagePager page={3} pageCount={3} onPageChange={() => {}} ariaLabel="最后一页" />);
    expect(screen.getByRole('button', { name: '首页' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '上一页' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '下一页' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '末页' })).toBeDisabled();
  });
});
