import { http } from '../../shared/api/http';
import type { ResourceCardData } from '../resource/types';

export type TopicPage = {
  id: number;
  title: string;
  slug: string;
  summary?: string;
  content?: string;
  coverImage?: string | null;
  heroTitle?: string;
  heroSubtitle?: string;
  badge?: string;
  ctaText?: string;
  ctaLink?: string;
  resourceIds?: number[];
  sortOrder?: number;
  isFeatured?: boolean;
  isActive?: boolean;
  createdAt?: string;
};

export type TopicDetailPayload = {
  topic: TopicPage;
  resources: ResourceCardData[];
};

export async function fetchTopics(): Promise<TopicPage[]> {
  const { data } = await http.get<TopicPage[]>('/topics');
  return data;
}

export async function fetchTopicDetail(slug: string): Promise<TopicDetailPayload> {
  const { data } = await http.get<TopicDetailPayload>(`/topics/${encodeURIComponent(slug)}`);
  return data;
}
