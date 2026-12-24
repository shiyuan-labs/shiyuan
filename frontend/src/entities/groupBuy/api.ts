import { http } from '../../shared/api/http';
import type { GroupBuyDetail, GroupBuyJoinResult } from './types';

export async function fetchGroupBuyDetail(slug: string, resourceId?: number): Promise<GroupBuyDetail> {
  const search = resourceId ? `?resourceId=${resourceId}` : '';
  const { data } = await http.get<GroupBuyDetail>(`/campaigns/${encodeURIComponent(slug)}/group-buy${search}`);
  return data;
}

export async function createGroupBuyTeam(slug: string, resourceId?: number): Promise<GroupBuyJoinResult> {
  const search = resourceId ? `?resourceId=${resourceId}` : '';
  const { data } = await http.post<GroupBuyJoinResult>(`/campaigns/${encodeURIComponent(slug)}/group-buy/teams${search}`);
  return data;
}

export async function joinGroupBuyTeam(slug: string, teamId: number): Promise<GroupBuyJoinResult> {
  const { data } = await http.post<GroupBuyJoinResult>(`/campaigns/${encodeURIComponent(slug)}/group-buy/teams/${teamId}/join`);
  return data;
}
