import { http } from '../../shared/api/http';

export type PublicCategory = {
  id: number;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  accentColor?: string;
};

export async function fetchPublicCategories(): Promise<PublicCategory[]> {
  const { data } = await http.get<PublicCategory[]>('/categories');
  return Array.isArray(data) ? data : [];
}
