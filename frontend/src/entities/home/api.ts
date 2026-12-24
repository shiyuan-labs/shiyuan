import { http } from '../../shared/api/http';
import type { HomePayload } from './types';

export async function fetchHome(): Promise<HomePayload> {
  const { data } = await http.get<HomePayload>('/home');
  return data;
}
