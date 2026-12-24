import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LoginPage } from './pages/LoginPage';

describe('Admin LoginPage', () => {
  it('renders the admin login form', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: '管理后台' })).toBeInTheDocument();
    expect(screen.getByLabelText('管理员邮箱')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '登录后台' })).toBeInTheDocument();
  });
});
