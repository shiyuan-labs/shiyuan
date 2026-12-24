import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPublicQuestion, fetchQuestions, searchQuestionResources, type PublicQuestion } from '../entities/qa/api';
import { hasUserSession } from '../features/auth/authStore';
import QaPage from './QaPage';

vi.mock('../entities/qa/api', () => ({
  fetchQuestions: vi.fn(),
  createPublicQuestion: vi.fn(),
  searchQuestionResources: vi.fn(),
}));

vi.mock('../features/auth/authStore', () => ({
  hasUserSession: vi.fn(),
}));

const mockedFetchQuestions = vi.mocked(fetchQuestions);
const mockedCreatePublicQuestion = vi.mocked(createPublicQuestion);
const mockedSearchQuestionResources = vi.mocked(searchQuestionResources);
const mockedHasUserSession = vi.mocked(hasUserSession);

const questions: PublicQuestion[] = [
  {
    id: 1,
    resourceId: 101,
    content: '购买后是否支持商用？',
    reply: '默认支持单项目商用，扩展授权请查看资源说明。',
    createdAt: '2026-05-21T06:00:00Z',
    userName: '买家 A',
  },
  {
    id: 2,
    resourceId: undefined,
    content: '有没有移动端适配说明？',
    reply: '',
    createdAt: '2026-05-21T07:00:00Z',
    userName: '匿名用户',
  },
];

function renderQa(initialPath = '/qa') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/qa" element={<QaPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('QaPage', () => {
  beforeEach(() => {
    mockedFetchQuestions.mockReset();
    mockedCreatePublicQuestion.mockReset();
    mockedSearchQuestionResources.mockReset();
    mockedSearchQuestionResources.mockResolvedValue([
      { id: 101, title: '测试资源', slug: 'test-resource' },
    ]);
    mockedHasUserSession.mockReset();
    mockedHasUserSession.mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
  });

  it('renders public questions and reply status in a semantic list', async () => {
    mockedFetchQuestions.mockResolvedValueOnce(questions);

    renderQa();

    expect(screen.getByRole('heading', { name: '公开问答' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: '公开问答列表' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('购买后是否支持商用？')).toBeInTheDocument();
    expect(within(list).getByText('默认支持单项目商用，扩展授权请查看资源说明。')).toBeInTheDocument();
    expect(within(list).getByText('已回复')).toBeInTheDocument();
    expect(within(list).getByText('等待回复')).toBeInTheDocument();
    expect(within(list).getByText('资源 #101')).toBeInTheDocument();
  });

  it('shows an error for empty submission without calling the api', async () => {
    const user = userEvent.setup();
    mockedFetchQuestions.mockResolvedValueOnce([]);

    renderQa();

    await screen.findByText('暂无公开问答');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    expect(screen.getByRole('alert')).toHaveTextContent('请输入提问内容');
    expect(mockedCreatePublicQuestion).not.toHaveBeenCalled();
  });

  it('clears the form, shows success and refreshes the list after successful submission', async () => {
    const user = userEvent.setup();
    mockedFetchQuestions.mockResolvedValueOnce([]).mockResolvedValueOnce(questions);
    mockedCreatePublicQuestion.mockResolvedValueOnce({ message: '提问已提交，等待管理员回复' });

    renderQa();

    await screen.findByText('暂无公开问答');
    await user.click(screen.getByLabelText('关联资源（选填）'));
    await user.click(await screen.findByRole('option', { name: /测试资源/ }));
    await user.type(screen.getByLabelText('提问内容'), '  购买后是否支持商用？  ');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    expect(mockedCreatePublicQuestion).toHaveBeenCalledWith({ resourceId: 101, content: '购买后是否支持商用？' });
    expect(await screen.findByRole('status')).toHaveTextContent('提问已提交，等待管理员回复');
    expect(screen.getByLabelText('关联资源（选填）')).toHaveValue('');
    expect(screen.getByLabelText('提问内容')).toHaveValue('');
    expect(await screen.findByText('购买后是否支持商用？')).toBeInTheDocument();
    expect(mockedFetchQuestions).toHaveBeenCalledTimes(2);
  });

  it('keeps submit success feedback when list refresh fails after submission', async () => {
    const user = userEvent.setup();
    mockedFetchQuestions.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('refresh failed'));
    mockedCreatePublicQuestion.mockResolvedValueOnce({ message: '提问已提交，等待管理员回复' });

    renderQa();

    await screen.findByText('暂无公开问答');
    await user.type(screen.getByLabelText('提问内容'), '刷新失败也不能误报提交失败');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    expect(await screen.findByRole('status')).toHaveTextContent('提问已提交，列表刷新失败，请稍后手动刷新');
    expect(screen.queryByText('提问提交失败，请稍后重试')).not.toBeInTheDocument();
  });

  it('submits a public question without a linked resource', async () => {
    const user = userEvent.setup();
    mockedFetchQuestions.mockResolvedValueOnce([]);
    mockedCreatePublicQuestion.mockResolvedValueOnce({ message: '提问已提交，等待管理员回复' });

    renderQa();

    await screen.findByText('暂无公开问答');
    await user.type(screen.getByLabelText('提问内容'), '不关联资源的公共问题');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    expect(mockedCreatePublicQuestion).toHaveBeenCalledWith({ resourceId: undefined, content: '不关联资源的公共问题' });
  });

  it('clears stale questions while refreshing after submission', async () => {
    const user = userEvent.setup();
    let resolveRefresh: (value: PublicQuestion[]) => void = () => undefined;
    mockedFetchQuestions
      .mockResolvedValueOnce(questions)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRefresh = resolve;
          }),
      );
    mockedCreatePublicQuestion.mockResolvedValueOnce({ message: '提问已提交，等待管理员回复' });

    renderQa();

    expect(await screen.findByText('购买后是否支持商用？')).toBeInTheDocument();
    await user.type(screen.getByLabelText('提问内容'), '新的公开问题');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    expect(screen.getByText('公开问答加载中...')).toBeInTheDocument();
    expect(screen.queryByText('购买后是否支持商用？')).not.toBeInTheDocument();

    resolveRefresh([questions[1]]);
    expect(await screen.findByText('有没有移动端适配说明？')).toBeInTheDocument();
  });

  it('does not submit unauthenticated questions and shows login-required guidance', async () => {
    const user = userEvent.setup();
    mockedHasUserSession.mockReturnValue(false);
    mockedFetchQuestions.mockResolvedValueOnce([]);

    renderQa();

    await screen.findByText('暂无公开问答');
    await user.type(screen.getByLabelText('提问内容'), '未登录问题');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    expect(mockedCreatePublicQuestion).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('请先登录后再提交问题');
  });

  it('shows login-required guidance when question creation is rejected with 401', async () => {
    const user = userEvent.setup();
    mockedFetchQuestions.mockResolvedValueOnce([]);
    mockedCreatePublicQuestion.mockRejectedValueOnce({ status: 401, message: 'Unauthorized' });

    renderQa();

    await screen.findByText('暂无公开问答');
    await user.type(screen.getByLabelText('提问内容'), '登录过期问题');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('请先登录后再提交问题');
  });

  it('keeps the newer post-submit refresh when a slower initial fetch resolves later', async () => {
    const user = userEvent.setup();
    let resolveInitial: (value: PublicQuestion[]) => void = () => undefined;
    let resolveRefresh: (value: PublicQuestion[]) => void = () => undefined;
    mockedFetchQuestions
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInitial = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRefresh = resolve;
          }),
      );
    mockedCreatePublicQuestion.mockResolvedValueOnce({ message: '提问已提交，等待管理员回复' });

    renderQa();

    await user.type(screen.getByLabelText('提问内容'), '新的公开问题');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    await act(async () => {
      resolveRefresh([questions[1]]);
    });
    expect(await screen.findByText('有没有移动端适配说明？')).toBeInTheDocument();

    await act(async () => {
      resolveInitial([questions[0]]);
    });
    expect(screen.getByText('有没有移动端适配说明？')).toBeInTheDocument();
    expect(screen.queryByText('购买后是否支持商用？')).not.toBeInTheDocument();
  });

  it('guards against rapid duplicate submits synchronously', async () => {
    const user = userEvent.setup();
    let resolveCreate: (value: { message: string }) => void = () => undefined;
    mockedFetchQuestions.mockResolvedValueOnce([]).mockResolvedValueOnce(questions);
    mockedCreatePublicQuestion.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );

    renderQa();

    await screen.findByText('暂无公开问答');
    await user.type(screen.getByLabelText('提问内容'), '重复提交问题');
    const submitButton = screen.getByRole('button', { name: '提交提问' });
    await Promise.all([user.click(submitButton), user.click(submitButton)]);

    expect(mockedCreatePublicQuestion).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveCreate({ message: '提问已提交，等待管理员回复' });
    });
  });
});

describe('QaPage.css', () => {
  it('does not reference undefined qa page design tokens and includes mobile min-width guards', () => {
    const css = readFileSync(resolve(__dirname, 'QaPage.css'), 'utf8');

    expect(css).not.toMatch(/var\(--color-(surface|primary)\)/);
    expect(css).toMatch(/\.qa-page__list[\s\S]*min-width:\s*0/);
    expect(css).toMatch(/\.qa-page__question[\s\S]*min-width:\s*0/);
    expect(css).toMatch(/\.qa-page__question-meta[\s\S]*min-width:\s*0/);
  });
});

describe('qa route', () => {
  afterEach(() => cleanup());

  it('/qa route is implemented by QaPage rather than PlaceholderPage', async () => {
    mockedFetchQuestions.mockReset();
    mockedHasUserSession.mockReset();
    mockedHasUserSession.mockReturnValue(true);
    mockedFetchQuestions.mockResolvedValueOnce([]);

    renderQa('/qa');

    expect(await screen.findByRole('heading', { name: '公开问答' })).toBeInTheDocument();
    expect(screen.queryByText('查看资源相关问答与讨论。')).not.toBeInTheDocument();
  });
});
