import { http } from '../../shared/api/http';
import type { ResourceCardData } from '../resource/types';

export type ArticleType = 'Guide' | 'Announcement';

export type ArticleListItem = {
  id: number;
  title: string;
  slug: string;
  excerpt?: string;
  coverImage?: string | null;
  type?: ArticleType;
  isPinned?: boolean;
  status?: string;
  seoTitle?: string;
  seoDescription?: string;
  focusKeyword?: string;
  publishedAt?: string | null;
  updatedAt?: string;
  createdAt?: string;
};

type ArticleDto = Omit<ArticleListItem, 'type'> & {
  type?: string | null;
};

type ArticleDetailDto = ArticleDto & {
  content?: string;
  body?: string;
  resources?: ResourceCardData[];
};

export type ArticleDetail = ArticleListItem & {
  content?: string;
  body?: string;
  resources?: ResourceCardData[];
};

type FetchArticlesParams = {
  type?: ArticleType;
};

const ALLOWED_TYPES: ArticleType[] = ['Guide', 'Announcement'];

export function normalizeArticleType(type?: string | null): ArticleType | undefined {
  return ALLOWED_TYPES.includes(type as ArticleType) ? (type as ArticleType) : undefined;
}

function normalizeArticle<T extends ArticleDto>(article: T): Omit<T, 'type'> & { type?: ArticleType } {
  return {
    ...article,
    type: normalizeArticleType(article.type),
  };
}

export async function fetchArticles(params: FetchArticlesParams = {}): Promise<ArticleListItem[]> {
  const type = normalizeArticleType(params.type);
  const { data } = await http.get<ArticleDto[]>('/articles', { params: type ? { type } : {} });
  return data.map(normalizeArticle);
}

export async function fetchArticleDetail(slug: string): Promise<ArticleDetail> {
  const { data } = await http.get<ArticleDetailDto>(`/articles/${encodeURIComponent(slug)}`);
  return normalizeArticle(data);
}
