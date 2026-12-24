import { Link } from 'react-router-dom';
import type { OnlinePaymentChannel } from '../../entities/payment/api';
import { onlinePaymentButtonLabel } from '../../entities/payment/api';
import { Icon } from '../../shared/ui/Icon';
import './OnlinePaymentButton.css';

type OnlinePaymentButtonProps = {
  channels: OnlinePaymentChannel[];
  href: string;
  className?: string;
  onClick?: () => void;
};

function isAlipay(channel: OnlinePaymentChannel) {
  return channel.code === 'alipay' || channel.name.includes('支付宝');
}

function isWechat(channel: OnlinePaymentChannel) {
  return channel.code === 'wechatpay'
    || channel.code === 'wxpay'
    || channel.name.includes('微信');
}

export function OnlinePaymentButton({ channels, href, className = '', onClick }: OnlinePaymentButtonProps) {
  const alipay = channels.find(isAlipay);
  const wechat = channels.find(isWechat);
  const isSplit = Boolean(alipay && wechat && channels.length === 2);
  const mode = isSplit
    ? 'split'
    : alipay && channels.length === 1
      ? 'alipay'
      : wechat && channels.length === 1
        ? 'wechat'
        : 'generic';

  const ariaLabel = isSplit
    ? '使用支付宝或微信支付'
    : mode === 'alipay'
      ? '使用支付宝'
      : mode === 'wechat'
        ? '使用微信支付'
        : onlinePaymentButtonLabel(channels);

  return (
    <Link
      to={href}
      className={`online-pay-button online-pay-button--${mode} ${className}`.trim()}
      onClick={onClick}
      aria-label={ariaLabel}
    >
      {isSplit ? (
        <>
          <span className="online-pay-button__half online-pay-button__half--alipay">
            <span className="online-pay-button__brand" aria-hidden="true">支</span>
            <span>使用支付宝</span>
          </span>
          <span className="online-pay-button__half online-pay-button__half--wechat">
            <span className="online-pay-button__brand" aria-hidden="true">微</span>
            <span>微信支付</span>
          </span>
        </>
      ) : mode === 'alipay' ? (
        <>
          <span className="online-pay-button__brand" aria-hidden="true">支</span>
          <span>使用支付宝</span>
          <Icon name="arrow-right" size={16} />
        </>
      ) : mode === 'wechat' ? (
        <>
          <span className="online-pay-button__brand" aria-hidden="true">微</span>
          <span>使用微信支付</span>
          <Icon name="arrow-right" size={16} />
        </>
      ) : (
        <>
          <span>{onlinePaymentButtonLabel(channels)}</span>
          <Icon name="arrow-right" size={16} />
        </>
      )}
    </Link>
  );
}
