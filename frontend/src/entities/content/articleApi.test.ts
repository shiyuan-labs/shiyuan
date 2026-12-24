import { describe, expect, it, vi, beforeEach } from 'vitest';
import { http } from '../../shared/api/http';
import { fetchArticleDetail, fetchArticles } from './articleApi';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
  },
}));

describe('articleApi', () => {
  beforeEach(() => {
    vi.mocked(http.get).mockReset();
  });

  it('requests /articles with an allowed type filter', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: [] });

    await fetchArticles({ type: 'Guide' });

    expect(http.get).toHaveBeenCalledWith('/articles', { params: { type: 'Guide' } });
  });

  it('omits unsupported type values from list requests', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: [] });

    await fetchArticles({ type: 'Admin' as 'Guide' });

    expect(http.get).toHaveBeenCalledWith('/articles', { params: {} });
  });

  it('normalizes unsupported article types from list payloads to undefined', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [
        { id: 1, slug: 'safe-guide', title: 'Safe guide', type: 'Guide' },
        { id: 2, slug: 'new-kind', title: 'New kind', type: 'AdminOnly' },
      ],
    });

    const result = await fetchArticles();

    expect(result).toEqual([
      { id: 1, slug: 'safe-guide', title: 'Safe guide', type: 'Guide' },
      { id: 2, slug: 'new-kind', title: 'New kind', type: undefined },
    ]);
  });

  it('normalizes unsupported article types from detail payloads to undefined', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: { id: 3, slug: 'detail', title: 'Detail', type: 'Surprise' },
    });

    const result = await fetchArticleDetail('detail');

    expect(result.type).toBeUndefined();
  });

  it('encodes slug when requesting article detail', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: { id: 1, slug: 'guide/one', title: 'Guide one' } });

    await fetchArticleDetail('guide/one');

    expect(http.get).toHaveBeenCalledWith('/articles/guide%2Fone');
  });
});
