import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { QuestionForm } from './QuestionForm';

vi.mock('../../shared/api/http', () => ({
  http: {
    post: vi.fn(),
  },
}));

const mockedPost = vi.mocked(http.post);

describe('QuestionForm', () => {
  beforeEach(() => {
    mockedPost.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows an error when question content is empty', async () => {
    const user = userEvent.setup();

    render(<QuestionForm resourceId={42} />);

    await user.click(screen.getByRole('button', { name: '提交提问' }));

    expect(screen.getByText('请输入提问内容')).toBeInTheDocument();
    expect(mockedPost).not.toHaveBeenCalled();
  });

  it('clears the form after a successful question submission', async () => {
    const user = userEvent.setup();
    mockedPost.mockResolvedValueOnce({ data: {} });

    render(<QuestionForm resourceId={42} />);

    const textarea = screen.getByLabelText('提问内容');
    await user.type(textarea, '这个资源支持商业使用吗？');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith('/resources/42/questions', { content: '这个资源支持商业使用吗？' });
    });
    expect(textarea).toHaveValue('');
  });

  it('shows an error when submission fails', async () => {
    const user = userEvent.setup();
    mockedPost.mockRejectedValueOnce(new Error('network error'));

    render(<QuestionForm resourceId={42} />);

    await user.type(screen.getByLabelText('提问内容'), '提交会失败吗？');
    await user.click(screen.getByRole('button', { name: '提交提问' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('提问提交失败，请稍后重试');
  });
});
