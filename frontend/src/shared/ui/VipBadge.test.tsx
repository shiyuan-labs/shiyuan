import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VipBadge } from './VipBadge';

describe('VipBadge', () => {
  it('renders an accessible VIP crown badge', () => {
    const { container } = render(<VipBadge />);

    expect(screen.getByLabelText('VIP 会员')).toHaveTextContent('VIP');
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
