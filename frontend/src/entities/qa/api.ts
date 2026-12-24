import { http } from '../../shared/api/http';

export type PublicQuestionDto = {
  id: number;
  resourceItemId?: number | null;
  content: string;
  reply?: string | null;
  createdAt?: string;
  resource?: {
    id?: number | null;
    title?: string | null;
    slug?: string | null;
  } | null;
  user?: {
    name?: string | null;
  } | null;
};

export type PublicQuestion = {
  id: number;
  resourceId?: number;
  resourceTitle?: string;
  resourceSlug?: string;
  content: string;
  reply: string;
  createdAt?: string;
  userName: string;
};

export type QuestionResourceOption = {
  id: number;
  title: string;
  slug: string;
};

export type CreatePublicQuestionInput = {
  resourceId?: number;
  content: string;
};

export type CreatePublicQuestionResult = {
  message: string;
};

function isQuestionRow(value: unknown): value is PublicQuestionDto {
  if (typeof value !== 'object' || value === null) return false;
  const question = value as Partial<PublicQuestionDto>;
  return Number.isSafeInteger(question.id) && typeof question.content === 'string' && question.content.trim().length > 0;
}

function normalizeQuestion(question: PublicQuestionDto): PublicQuestion {
  const resourceItemId = question.resourceItemId;
  const resourceId = typeof resourceItemId === 'number' && Number.isSafeInteger(resourceItemId) && resourceItemId > 0
    ? resourceItemId
    : undefined;
  const reply = typeof question.reply === 'string' ? question.reply : '';
  const userName = typeof question.user?.name === 'string' ? question.user.name.trim() : '';

  const resourceTitle = typeof question.resource?.title === 'string' ? question.resource.title.trim() : '';
  const resourceSlug = typeof question.resource?.slug === 'string' ? question.resource.slug.trim() : '';

  return {
    id: question.id,
    resourceId,
    resourceTitle: resourceTitle || undefined,
    resourceSlug: resourceSlug || undefined,
    content: question.content,
    reply,
    createdAt: typeof question.createdAt === 'string' ? question.createdAt : undefined,
    userName: userName || '匿名用户',
  };
}

export async function fetchQuestions() {
  const { data } = await http.get<unknown>('/questions');
  if (!Array.isArray(data)) return [];
  return data.filter(isQuestionRow).map(normalizeQuestion);
}

export async function createPublicQuestion(input: CreatePublicQuestionInput) {
  const payload: { resourceId?: number; content: string } = {
    content: input.content.trim(),
  };

  if (typeof input.resourceId === 'number' && Number.isSafeInteger(input.resourceId) && input.resourceId > 0) {
    payload.resourceId = input.resourceId;
  }

  const { data } = await http.post<CreatePublicQuestionResult>('/questions', payload);
  return data;
}

export async function searchQuestionResources(keyword: string): Promise<QuestionResourceOption[]> {
  const { data } = await http.get<unknown>('/resources/options', {
    params: { search: keyword.trim() },
  });
  if (!Array.isArray(data)) return [];
  return data
    .filter((item): item is QuestionResourceOption => (
      typeof item === 'object'
      && item !== null
      && Number.isSafeInteger((item as QuestionResourceOption).id)
      && typeof (item as QuestionResourceOption).title === 'string'
      && typeof (item as QuestionResourceOption).slug === 'string'
    ))
    .map((item) => ({ id: item.id, title: item.title, slug: item.slug }));
}
