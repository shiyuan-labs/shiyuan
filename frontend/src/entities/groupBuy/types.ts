import type { HomeCampaign } from '../home/types';
import type { Resource } from '../resource/types';

export type GroupBuyTeam = {
  id: number;
  leaderName: string;
  joinedCount: number;
  requiredSize: number;
  remaining: number;
  expiresAt: string;
  createdAt?: string;
};

export type GroupBuyDetail = {
  campaign: HomeCampaign;
  resource: Resource;
  resources?: Resource[];
  targetResourceIds?: number[];
  teams: GroupBuyTeam[];
  joinedTeamId?: number | null;
  joinedTeamStatus?: string | null;
  ownedResource?: boolean;
  serverTime: string;
};

export type GroupBuyJoinResult = {
  teamId: number;
  paid: boolean;
  completed: boolean;
  remaining: number;
  orderNo?: string;
  expiresAt: string;
  walletBalance: number;
};
