import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LegalPage from './LegalPage';

function renderLegal(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/legal/:page" element={<LegalPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LegalPage', () => {
  afterEach(cleanup);

  it('keeps refund rules inside the user agreement', () => {
    renderLegal('/legal/terms');

    expect(screen.getByRole('heading', { name: '用户协议' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '退款规则' })).toBeInTheDocument();
    expect(screen.getByText(/可在对应订单详情页对已支付订单提交退款申请/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '内容审核' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '账号封禁与解封' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'copyright@src.best' })).toHaveAttribute('href', 'mailto:copyright@src.best');
  });

  it('renders the copyright complaint page with evidence requirements and contact email', () => {
    renderLegal('/legal/copyright');

    expect(screen.getByRole('heading', { name: '侵权投诉' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '提交材料' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'copyright@src.best' })).toHaveAttribute('href', 'mailto:copyright@src.best');
  });
});
