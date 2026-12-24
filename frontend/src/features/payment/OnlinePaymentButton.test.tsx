import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { OnlinePaymentChannel } from '../../entities/payment/api';
import { OnlinePaymentButton } from './OnlinePaymentButton';

function channel(id: number, code: string, name: string): OnlinePaymentChannel {
  return {
    id,
    code,
    name,
    provider: 'Yipay',
    sortOrder: id,
    isActive: true,
    supportsResource: true,
    supportsMembership: true,
  };
}

function renderButton(channels: OnlinePaymentChannel[]) {
  return render(
    <MemoryRouter>
      <OnlinePaymentButton channels={channels} href="/pay/R1" />
    </MemoryRouter>,
  );
}

describe('OnlinePaymentButton', () => {
  it('uses the Alipay blue style when only Alipay is enabled', () => {
    renderButton([channel(1, 'alipay', '支付宝')]);

    const button = screen.getByRole('link', { name: '使用支付宝' });
    expect(button).toHaveClass('online-pay-button--alipay');
    expect(button).toHaveTextContent('使用支付宝');
  });

  it('uses the WeChat green style when only WeChat Pay is enabled', () => {
    renderButton([channel(2, 'wechatpay', '微信支付')]);

    const button = screen.getByRole('link', { name: '使用微信支付' });
    expect(button).toHaveClass('online-pay-button--wechat');
    expect(button).toHaveTextContent('使用微信支付');
  });

  it('splits the button into Alipay and WeChat halves when both are enabled', () => {
    renderButton([
      channel(1, 'alipay', '支付宝'),
      channel(2, 'wechatpay', '微信支付'),
    ]);

    const button = screen.getByRole('link', { name: '使用支付宝或微信支付' });
    expect(button).toHaveClass('online-pay-button--split');
    expect(within(button).getByText('使用支付宝')).toBeInTheDocument();
    expect(within(button).getByText('微信支付')).toBeInTheDocument();
  });
});
