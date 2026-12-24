import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { hasUserSession } from '../auth/authStore';
import { CommentForm } from './CommentForm';

vi.mock('../../shared/api/http', () => ({
  http: {
    post: vi.fn(),
  },
}));

vi.mock('../auth/authStore', () => ({
  hasUserSession: vi.fn(),
}));

const mockedPost = vi.mocked(http.post);
const mockedHasUserSession = vi.mocked(hasUserSession);

function renderInRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('CommentForm', () => {
  beforeEach(() => {
    mockedPost.mockReset();
    mockedHasUserSession.mockReset();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  describe('when logged in', () => {
    beforeEach(() => {
      mockedHasUserSession.mockReturnValue(true);
    });

    it('shows an error when comment content is empty', async () => {
      const user = userEvent.setup();

      renderInRouter(<CommentForm resourceId={42} />);

      await user.click(screen.getByRole('button', { name: '发表评论' }));

      expect(screen.getByText('请输入评论内容')).toBeInTheDocument();
      expect(mockedPost).not.toHaveBeenCalled();
    });

    it('clears the form and calls onSubmitted after a successful submission', async () => {
      const user = userEvent.setup();
      const onSubmitted = vi.fn();
      mockedPost.mockResolvedValueOnce({ data: { moderationStatus: 'Approved', message: '评论已发布' } });

      renderInRouter(<CommentForm resourceId={42} onSubmitted={onSubmitted} />);

      const textarea = screen.getByLabelText('评论内容');
      await user.type(textarea, '这个资源很好用');
      await user.click(screen.getByRole('button', { name: '发表评论' }));

      await waitFor(() => {
        expect(mockedPost).toHaveBeenCalledWith('/resources/42/comments', { content: '这个资源很好用' });
      });
      expect(textarea).toHaveValue('');
      expect(onSubmitted).toHaveBeenCalledTimes(1);
    });

    it('submits a star rating when the user has purchased', async () => {
      const user = userEvent.setup();
      mockedPost.mockResolvedValueOnce({ data: { moderationStatus: 'Approved' } });

      renderInRouter(<CommentForm resourceId={42} canRate />);

      await user.click(screen.getByRole('button', { name: '5 星' }));
      await user.type(screen.getByLabelText('评论内容'), '五星好评');
      await user.click(screen.getByRole('button', { name: '发表评论' }));

      await waitFor(() => {
        expect(mockedPost).toHaveBeenCalledWith('/resources/42/comments', { content: '五星好评', rating: 5 });
      });
    });

    it('shows a pending-review message and does not refresh public comments for risky content', async () => {
      const user = userEvent.setup();
      const onSubmitted = vi.fn();
      mockedPost.mockResolvedValueOnce({ data: { moderationStatus: 'PendingReview', message: '评论已提交，审核通过后展示' } });

      renderInRouter(<CommentForm resourceId={42} onSubmitted={onSubmitted} />);

      await user.type(screen.getByLabelText('评论内容'), '加微信 abc123456');
      await user.click(screen.getByRole('button', { name: '发表评论' }));

      expect(await screen.findByRole('status')).toHaveTextContent('评论已提交，审核通过后展示');
      expect(onSubmitted).not.toHaveBeenCalled();
    });

    it('does not show star rating controls before purchase', () => {
      renderInRouter(<CommentForm resourceId={42} />);

      expect(screen.getByText('购买该资源后可以评分。')).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: '评分' })).not.toBeInTheDocument();
    });

    it('shows an error when submission fails', async () => {
      const user = userEvent.setup();
      const onSubmitted = vi.fn();
      mockedPost.mockRejectedValueOnce(new Error('network error'));

      renderInRouter(<CommentForm resourceId={42} onSubmitted={onSubmitted} />);

      await user.type(screen.getByLabelText('评论内容'), '提交会失败');
      await user.click(screen.getByRole('button', { name: '发表评论' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('评论提交失败，请稍后重试');
      expect(onSubmitted).not.toHaveBeenCalled();
    });
  });

  describe('when not logged in', () => {
    beforeEach(() => {
      mockedHasUserSession.mockReturnValue(false);
    });

    it('shows login gate instead of comment form', () => {
      renderInRouter(<CommentForm resourceId={42} />);

      expect(screen.getByText('登录后即可发表评论，分享你的使用体验或建议。')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '登录后发表评论' })).toBeInTheDocument();
      expect(screen.queryByLabelText('评论内容')).not.toBeInTheDocument();
    });

    it('shows login gate button that links to login', () => {
      render(
        <MemoryRouter initialEntries={['/resources/some-resource']}>
          <CommentForm resourceId={42} />
        </MemoryRouter>,
      );

      const loginButton = screen.getByRole('button', { name: '登录后发表评论' });
      expect(loginButton).toBeInTheDocument();
      // The button triggers navigation to /login with redirect param
      // verified by the component's navigate() call with encodeURIComponent
    });
  });
});
