import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CategoryShortcutGrid } from './CategoryShortcutGrid';

describe('CategoryShortcutGrid', () => {
  it('links category to resources query', () => {
    render(
      <MemoryRouter>
        <CategoryShortcutGrid categories={[{ id: 1, name: '网站源码', slug: 'source-code' }]} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /网站源码/ })).toHaveAttribute(
      'href',
      '/resources?category=source-code',
    );
  });
});
