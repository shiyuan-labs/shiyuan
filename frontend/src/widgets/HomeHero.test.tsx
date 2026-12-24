import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { HomeHero } from './HomeHero';

describe('HomeHero', () => {
  it('renders one primary action and one membership link', () => {
    render(
      <MemoryRouter>
        <HomeHero title="源码、服务端、建站方案，按交付记录买。" subtitle="站长直营，网盘交付。" />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: '看全部货源' })).toHaveAttribute('href', '/resources');
    expect(screen.getByRole('link', { name: '会员价' })).toHaveAttribute('href', '/vip');
  });
});
