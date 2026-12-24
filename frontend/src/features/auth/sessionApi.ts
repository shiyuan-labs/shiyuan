import { http } from '../../shared/api/http';

export type AccountSession = {
  id: number;
  createdAt: string;
  lastUsedAt?: string | null;
  expiresAt: string;
  ipAddress: string;
  userAgent: string;
  isCurrent: boolean;
};

export async function fetchAccountSessions(): Promise<AccountSession[]> {
  const { data } = await http.get<AccountSession[]>('/account/sessions');
  return data;
}

export async function revokeAccountSession(id: number): Promise<{ success: boolean; current: boolean }> {
  const { data } = await http.delete<{ success: boolean; current: boolean }>(`/account/sessions/${id}`);
  return data;
}

export async function logoutOtherDevices(): Promise<number> {
  const { data } = await http.post<{ revoked: number }>('/account/sessions/logout-others');
  return data.revoked;
}
