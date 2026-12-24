import { describe, expect, it, vi, beforeEach } from 'vitest';
import { http } from '../../shared/api/http';
import { createPublicQuestion, fetchQuestions, searchQuestionResources } from './api';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('qa api', () => {
  beforeEach(() => {
    vi.mocked(http.get).mockReset();
    vi.mocked(http.post).mockReset();
  });

  it('fetches public questions from /questions and maps resourceItemId', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [
        {
          id: 7,
          resourceItemId: 42,
          content: '这个资源支持商用吗？',
          reply: '支持单项目商用。',
          createdAt: '2026-05-21T04:00:00Z',
          resource: { id: 42, title: '测试资源', slug: 'test-resource' },
          user: { name: '小源' },
        },
      ],
    });

    const result = await fetchQuestions();

    expect(http.get).toHaveBeenCalledWith('/questions');
    expect(result).toEqual([
      {
        id: 7,
        resourceId: 42,
        resourceTitle: '测试资源',
        resourceSlug: 'test-resource',
        content: '这个资源支持商用吗？',
        reply: '支持单项目商用。',
        createdAt: '2026-05-21T04:00:00Z',
        userName: '小源',
      },
    ]);
  });

  it('returns an empty list when the backend questions payload is not an array', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: { items: [] } });

    await expect(fetchQuestions()).resolves.toEqual([]);
  });

  it('skips invalid question rows and safely coerces optional reply and userName fields', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [
        { id: '7', content: 'bad id', reply: 'ignored', user: { name: 'ignored' } },
        { id: 8, content: '', reply: 'ignored', user: { name: 'ignored' } },
        { id: 9, content: '有效问题', reply: 123, user: { name: 456 }, resourceItemId: 'bad' },
        { id: 10, content: '带回复问题', reply: '  回复保留  ', user: { name: '  小源  ' }, resourceItemId: 11 },
      ],
    });

    await expect(fetchQuestions()).resolves.toEqual([
      {
        id: 9,
        resourceId: undefined,
        resourceTitle: undefined,
        resourceSlug: undefined,
        content: '有效问题',
        reply: '',
        createdAt: undefined,
        userName: '匿名用户',
      },
      {
        id: 10,
        resourceId: 11,
        resourceTitle: undefined,
        resourceSlug: undefined,
        content: '带回复问题',
        reply: '  回复保留  ',
        createdAt: undefined,
        userName: '小源',
      },
    ]);
  });

  it('creates a public question through /questions with trimmed content and resourceId', async () => {
    vi.mocked(http.post).mockResolvedValueOnce({ data: { message: '提问已提交，等待管理员回复' } });

    const result = await createPublicQuestion({ resourceId: 9, content: '  需要部署说明吗？  ' });

    expect(http.post).toHaveBeenCalledWith('/questions', { resourceId: 9, content: '需要部署说明吗？' });
    expect(result).toEqual({ message: '提问已提交，等待管理员回复' });
  });

  it('omits resourceId for blank or non-positive resource input', async () => {
    vi.mocked(http.post).mockResolvedValueOnce({ data: { message: 'ok' } });

    await createPublicQuestion({ resourceId: undefined, content: '  公开问题  ' });

    expect(http.post).toHaveBeenCalledWith('/questions', { content: '公开问题' });
  });

  it('omits unsafe integer resourceId values when creating a public question', async () => {
    vi.mocked(http.post).mockResolvedValueOnce({ data: { message: 'ok' } });

    await createPublicQuestion({ resourceId: Number.MAX_SAFE_INTEGER + 1, content: '  公开问题  ' });

    expect(http.post).toHaveBeenCalledWith('/questions', { content: '公开问题' });
  });
});

  it('searches linkable resources through /resources/options', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [
        { id: 5, title: '资源 A', slug: 'resource-a' },
        { id: 'bad', title: '忽略', slug: 'ignored' },
      ],
    });

    await expect(searchQuestionResources('  资源  ')).resolves.toEqual([
      { id: 5, title: '资源 A', slug: 'resource-a' },
    ]);
    expect(http.get).toHaveBeenCalledWith('/resources/options', { params: { search: '资源' } });
  });
