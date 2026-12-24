import { describe, expect, it, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { http } from '../../shared/api/http';
import { fetchTopicDetail, fetchTopics } from './topicApi';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
  },
}));

describe('topicApi', () => {
  beforeEach(() => {
    vi.mocked(http.get).mockReset();
  });

  it('requests active user topics from /topics and preserves DTO fields', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [
        {
          id: 1,
          title: 'AI 专题',
          slug: 'ai-topic',
          summary: '专题摘要',
          content: '专题正文',
          coverImage: 'https://example.com/topic.png',
          heroTitle: '英雄标题',
          heroSubtitle: '英雄副标题',
          badge: 'Featured',
          ctaText: '查看资源',
          ctaLink: '/resources',
          resourceIds: [10, 11],
          sortOrder: 2,
          isFeatured: true,
          isActive: true,
          createdAt: '2026-05-21T00:00:00Z',
        },
      ],
    });

    const result = await fetchTopics();

    expect(http.get).toHaveBeenCalledWith('/topics');
    expect(result[0]).toMatchObject({
      title: 'AI 专题',
      slug: 'ai-topic',
      heroTitle: '英雄标题',
      resourceIds: [10, 11],
      isFeatured: true,
      isActive: true,
    });
  });

  it('encodes slug when requesting topic detail and returns topic/resources envelope', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: {
        topic: { id: 2, title: '安全专题', slug: 'safe/topic', summary: '摘要', content: '正文' },
        resources: [{ id: 9, slug: 'resource/one', title: '资源一', price: 199, memberPrice: 99, coverUrl: '/r.png' }],
      },
    });

    const result = await fetchTopicDetail('safe/topic');

    expect(http.get).toHaveBeenCalledWith('/topics/safe%2Ftopic');
    expect(result.topic.title).toBe('安全专题');
    expect(result.resources).toEqual([
      { id: 9, slug: 'resource/one', title: '资源一', price: 199, memberPrice: 99, coverUrl: '/r.png' },
    ]);
  });

  it('does not depend on widget-layer ResourceCard types', () => {
    const source = readFileSync('src/entities/content/topicApi.ts', 'utf8');

    expect(source).not.toContain('../../widgets/ResourceCard');
  });
});
