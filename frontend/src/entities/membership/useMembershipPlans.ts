import { useQuery } from '@tanstack/react-query';
import { fetchMembershipPlans } from './api';

/**
 * Public membership plans are shared by every resource card, so React Query
 * deduplicates the request. Cards keep the tooltip closed until the visitor
 * asks for it, which also keeps the first render free of extra requests.
 */
export function useMembershipPlans(enabled = true) {
  return useQuery({
    queryKey: ['membership-plans'],
    queryFn: fetchMembershipPlans,
    enabled,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  });
}
