import { http } from '../../shared/api/http';
import type { HomeCampaign } from '../home/types';

export type CampaignListParams = {
  placement?: string;
  topicSlug?: string;
};

export async function fetchCampaigns(params: CampaignListParams = {}): Promise<HomeCampaign[]> {
  const search = new URLSearchParams();
  if (params.placement) search.set('placement', params.placement);
  if (params.topicSlug) search.set('topicSlug', params.topicSlug);
  const suffix = search.toString() ? `?${search.toString()}` : '';
  const { data } = await http.get<HomeCampaign[]>(`/campaigns${suffix}`);
  return data;
}
