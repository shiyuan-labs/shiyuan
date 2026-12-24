import { useQuery } from '@tanstack/react-query';
import { fetchAccountSummary } from '../account/api';

/** Only runs for signed-in VIPs, and only when the tooltip is opened. */
export function useCurrentMembership(enabled = true) {
  return useQuery({
    queryKey: ['account-membership-plan'],
    queryFn: fetchAccountSummary,
    enabled,
    select: (summary) => summary.membership?.active ? summary.membership : null,
    staleTime: 60_000,
    gcTime: 30 * 60_000,
  });
}
