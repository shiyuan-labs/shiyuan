import { useQuery } from '@tanstack/react-query';
import { fetchOnlinePaymentChannels } from '../../entities/payment/api';
import { OnlinePaymentButton } from './OnlinePaymentButton';

type OnlinePaymentLinkProps = {
  orderNo?: string | null;
  orderType: 'Resource' | 'Membership' | 'Recharge';
  className?: string;
};

export function OnlinePaymentLink({ orderNo, orderType, className = '' }: OnlinePaymentLinkProps) {
  const channelsQuery = useQuery({
    queryKey: ['online-payment-channels', orderType],
    queryFn: () => fetchOnlinePaymentChannels(orderType),
    staleTime: 5 * 60_000,
  });

  if (!orderNo || !channelsQuery.data?.length) {
    return null;
  }

  return (
    <OnlinePaymentButton
      channels={channelsQuery.data}
      href={`/pay/${encodeURIComponent(orderNo)}`}
      className={className}
    />
  );
}
