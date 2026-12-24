import { http } from '../../shared/api/http';
import type { FetchResourcesParams, Resource, ResourceListPayload } from './types';

type RawResourceListPayload = Partial<Omit<ResourceListPayload, 'items' | 'total'>> & {
  items?: unknown;
  total?: unknown;
};

function normalizeResourceListPayload(payload: RawResourceListPayload | Resource[] | null | undefined): ResourceListPayload {
  if (Array.isArray(payload)) {
    return {
      items: payload,
      total: payload.length,
    };
  }

  if (!payload || typeof payload !== 'object') {
    return {
      items: [],
      total: 0,
    };
  }

  const items = Array.isArray(payload.items) ? payload.items : [];
  const total = typeof payload.total === 'number' ? payload.total : items.length;

  return {
    ...payload,
    items,
    total,
  };
}

export async function fetchResources(params: FetchResourcesParams = {}): Promise<ResourceListPayload> {
  const { keyword, page, pageSize, excludeIds, ...rest } = params;
  const { data } = await http.get<RawResourceListPayload | Resource[] | null | undefined>('/resources', {
    params: {
      ...rest,
      page: page ?? 1,
      pageSize: pageSize ?? 20,
      ...(keyword ? { search: keyword } : {}),
      ...(excludeIds?.length ? { excludeIds: excludeIds.join(',') } : {}),
    },
  });
  return normalizeResourceListPayload(data);
}

export async function fetchResourcesBySlugs(slugs: string[]): Promise<Resource[]> {
  const uniqueSlugs = [...new Set(slugs.map((slug) => slug.trim()).filter(Boolean))];
  if (uniqueSlugs.length === 0) {
    return [];
  }

  const { data } = await http.get<Resource[] | null | undefined>('/resources/by-slugs', {
    params: { slugs: uniqueSlugs.join(',') },
  });
  return Array.isArray(data) ? data : [];
}
