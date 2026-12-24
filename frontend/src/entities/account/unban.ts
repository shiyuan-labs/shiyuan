import { http } from '../../shared/api/http';

export type UnbanAppeal = {
  id: number;
  status: string;
  realName: string;
  idCardMasked: string;
  reviewNote?: string;
  createdAt?: string;
  reviewedAt?: string | null;
};

export type UnbanStatus = {
  banned: boolean;
  banReason?: string;
  violationCount: number;
  canAppeal: boolean;
  agreementVersion: string;
  appeal?: UnbanAppeal | null;
};

export async function fetchUnbanStatus(): Promise<UnbanStatus> {
  const { data } = await http.get<UnbanStatus>('/account/unban');
  return data;
}

export async function submitUnbanAppeal(input: {
  realName: string;
  idCardNumber: string;
  acceptedAgreement: boolean;
}): Promise<{ id: number; message: string; status: string; idCardMasked: string }> {
  const { data } = await http.post<{ id: number; message: string; status: string; idCardMasked: string }>('/account/unban-appeal', input);
  return data;
}
