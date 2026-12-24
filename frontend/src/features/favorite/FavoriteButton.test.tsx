import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { saveUserSession } from '../auth/authStore';
import { FavoriteButton } from './FavoriteButton';

vi.mock('../../shared/api/http', () => ({
  http: {
    post: vi.fn(),
  },
}));

const mockedPost = vi.mocked(http.post);

function LoginProbe() {
  const location = useLocation();
  return <div>登录页 redirect={new URLSearchParams(location.search).get('redirect')}</div>;
}

function renderFavoriteButton(initialPath = '/resources/demo-resource?from=detail', initiallyFavorited = false) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route
          path="/resources/:slug"
          element={<FavoriteButton resourceId={42} initiallyFavorited={initiallyFavorited} />}
        />
        <Route path="/login" element={<LoginProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('FavoriteButton', () => {
  beforeEach(() => {
    mockedPost.mockReset();
    saveUserSession({ token: '', user: { id: 1, role: 'User', name: '测试用户' } });
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('navigates anonymous users to login with current path redirect', async () => {
    const user = userEvent.setup();
    window.localStorage.clear();

    renderFavoriteButton();

    await user.click(screen.getByRole('button', { name: '收藏' }));

    expect(await screen.findByText('登录页 redirect=/resources/demo-resource?from=detail')).toBeInTheDocument();
    expect(mockedPost).not.toHaveBeenCalled();
  });

  it('posts favorite request for logged-in users', async () => {
    const user = userEvent.setup();
    mockedPost.mockResolvedValueOnce({ data: {} });

    renderFavoriteButton();

    await user.click(screen.getByRole('button', { name: '收藏' }));

    expect(mockedPost).toHaveBeenCalledWith('/resources/42/favorite');
  });

  it('shows an error when favorite API fails', async () => {
    const user = userEvent.setup();
    mockedPost.mockRejectedValueOnce(new Error('network error'));

    renderFavoriteButton();

    await user.click(screen.getByRole('button', { name: '收藏' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('收藏失败，请稍后重试');
    expect(screen.getByRole('button', { name: '收藏' })).toBeEnabled();
  });

  it('disables the button when the resource is already favorited', () => {
    renderFavoriteButton('/resources/demo-resource', true);

    const button = screen.getByRole('button', { name: '已收藏' });
    expect(button).toBeDisabled();
    expect(mockedPost).not.toHaveBeenCalled();
  });

  it('disables the button while favorite request is submitting to prevent duplicate clicks', async () => {
    const user = userEvent.setup();
    let resolveRequest: (value: unknown) => void = () => undefined;
    mockedPost.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );

    renderFavoriteButton();

    await user.click(screen.getByRole('button', { name: '收藏' }));

    expect(screen.getByRole('button', { name: '收藏中...' })).toBeDisabled();
    expect(mockedPost).toHaveBeenCalledTimes(1);

    resolveRequest({ data: {} });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '已收藏' })).toBeDisabled();
    });
  });
});
