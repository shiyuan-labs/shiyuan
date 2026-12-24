import { beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { fetchResources } from './api';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
  },
}));

const mockedGet = vi.mocked(http.get);

describe('resource api', () => {
  beforeEach(() => {
    mockedGet.mockReset();
  });

  it('normalizes a resource list payload when items are missing', async () => {
    mockedGet.mockResolvedValueOnce({ data: { total: 0, page: 1, pageSize: 20 } });

    await expect(fetchResources({ page: 1 })).resolves.toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
  });

  it('normalizes a bare resource array into the list payload contract', async () => {
    mockedGet.mockResolvedValueOnce({
      data: [{ id: 9, slug: 'bare-array-resource', title: '裸数组资源', price: 59 }],
    });

    await expect(fetchResources({ page: 1 })).resolves.toEqual({
      items: [{ id: 9, slug: 'bare-array-resource', title: '裸数组资源', price: 59 }],
      total: 1,
    });
  });

  it('normalizes non-array items into an empty resource list', async () => {
    mockedGet.mockResolvedValueOnce({
      data: { items: null, total: 'broken', page: 2, pageSize: 20 },
    });

    await expect(fetchResources({ page: 2 })).resolves.toEqual({
      items: [],
      total: 0,
      page: 2,
      pageSize: 20,
    });
  });

  it('normalizes nullish responses into an empty resource list', async () => {
    mockedGet.mockResolvedValueOnce({ data: null });

    await expect(fetchResources({ page: 1 })).resolves.toEqual({
      items: [],
      total: 0,
    });
  });

  it('includes pageSize=20 in the API request params', async () => {
    mockedGet.mockResolvedValueOnce({
      data: { items: [{ id: 1, slug: 'a', title: 'A', price: 99 }], total: 1, page: 1, pageSize: 20 },
    });

    await fetchResources({ category: 'web', page: 1 });

    expect(mockedGet).toHaveBeenCalledWith('/resources', {
      params: expect.objectContaining({ pageSize: 20 }),
    });
  });
});
