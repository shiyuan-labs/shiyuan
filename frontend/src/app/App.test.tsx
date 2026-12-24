import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders mobile user shell placeholder', () => {
    render(<App />);
    expect(screen.getAllByText('拾源').length).toBeGreaterThan(0);
  });
});
