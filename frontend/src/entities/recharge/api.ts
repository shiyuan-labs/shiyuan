import { http } from '../../shared/api/http';
import type { RechargeCatalog, RechargeOrderResult } from './types';

export async function fetchRechargeCatalog(): Promise<RechargeCatalog> {
  const { data } = await http.get<RechargeCatalog>('/recharge/packages');
  return data;
}

export async function createRechargeOrder(packageId: number): Promise<RechargeOrderResult> {
  const { data } = await http.post<RechargeOrderResult>('/recharge/orders', { packageId });
  return data;
}
