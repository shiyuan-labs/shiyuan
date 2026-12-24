import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ResourceFilterSheet } from './ResourceFilterSheet';

describe('ResourceFilterSheet', () => {
  it('calls onApply with selected sort and resets page', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();

    render(
      <ResourceFilterSheet
        open
        categories={[]}
        value={{ sort: 'latest', page: 3 }}
        onApply={onApply}
        onClose={() => {}}
      />,
    );

    await user.click(screen.getByLabelText('销量优先'));
    await user.click(screen.getByRole('button', { name: '应用筛选' }));

    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ sort: 'sales', page: 1 }));
  });
});
