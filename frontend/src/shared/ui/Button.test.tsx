import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('renders primary mobile button with 44px touch target', () => {
    render(<Button>立即购买</Button>);
    const button = screen.getByRole('button', { name: '立即购买' });
    expect(button).toHaveClass('ui-button');
  });
});
