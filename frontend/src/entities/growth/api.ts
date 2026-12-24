import { http } from '../../shared/api/http';

export type GrowthSummary = {
  level: number;
  experience: number;
  maxLevel: number;
  currentLevelXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  nextLevelCost: number;
  progressPercent: number;
  streak: number;
  checkedInToday: boolean;
  todayRewardStars: number;
  todayBonusStars: number;
  lastCheckInDate?: string | null;
};

export type BuiltInAvatar = {
  key: string;
  name: string;
  style: string;
  url: string;
};

export type AvatarFrameOption = {
  key: string;
  name: string;
  kind: string;
  vipOnly: boolean;
  available: boolean;
};

export type AvatarCatalog = {
  builtIns: BuiltInAvatar[];
  frames: AvatarFrameOption[];
  current: {
    avatarType: string;
    avatarKey: string;
    avatarUrl: string;
    pendingAvatarUrl?: string | null;
    avatarReviewStatus?: string;
    avatarReviewReason?: string;
    avatarFrameKey: string;
    avatarFrameSelectedKey?: string;
    defaultAvatarFrameKey: string;
    level: number;
    experience: number;
    isVip: boolean;
  };
};

export type LeaderboardEntry = {
  rank: number;
  id: number;
  name: string;
  level: number;
  experience: number;
  avatarUrl?: string;
  avatarType?: string;
  avatarKey?: string;
  isVip: boolean;
  avatarFrameKey: string;
};

export type LeaderboardResponse = {
  myRank: number;
  totalUsers: number;
  items: LeaderboardEntry[];
};

export type CheckInResult = {
  alreadyCheckedIn: boolean;
  baseStars: number;
  bonusStars: number;
  totalStars: number;
  baseExperience: number;
  bonusExperience: number;
  totalExperience: number;
  streak: number;
  walletBalance: number;
  checkInCoinBalance: number;
  growth: GrowthSummary;
};

export async function fetchGrowth(): Promise<GrowthSummary> {
  const { data } = await http.get<GrowthSummary>('/account/growth');
  return data;
}

export async function checkInAccount(): Promise<CheckInResult> {
  const { data } = await http.post<CheckInResult>('/account/check-in');
  return data;
}

export async function fetchLeaderboard(): Promise<LeaderboardResponse> {
  const { data } = await http.get<LeaderboardResponse>('/account/leaderboard');
  return data;
}

export async function fetchAvatarCatalog(): Promise<AvatarCatalog> {
  const { data } = await http.get<AvatarCatalog>('/account/avatars');
  return data;
}

export async function selectBuiltInAvatar(avatarKey: string): Promise<{ avatarType: string; avatarKey: string; avatarUrl: string }> {
  const { data } = await http.put<{ avatarType: string; avatarKey: string; avatarUrl: string }>('/account/avatar/builtin', { avatarKey });
  return data;
}

export async function selectAvatarFrame(frameKey: string): Promise<{ avatarFrameKey: string }> {
  const { data } = await http.put<{ avatarFrameKey: string }>('/account/avatar/frame', { frameKey });
  return data;
}
