import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SliderCaptcha } from './SliderCaptcha';
import { requestCaptcha } from '../../features/auth/authApi';

vi.mock('../../features/auth/authApi', () => ({
  requestCaptcha: vi.fn(),
}));

describe('SliderCaptcha', () => {
  it('loads a slider challenge for the current account', async () => {
    vi.mocked(requestCaptcha).mockResolvedValue({
      challengeId: 'challenge-1',
      mode: 'slider',
      background: 'data:image/png;base64,bg',
      piece: 'data:image/png;base64,piece',
      width: 320,
      height: 160,
      pieceSize: 48,
      pieceY: 40,
      expiresInSeconds: 120,
    });

    render(
      <SliderCaptcha
        scope="register"
        account="user@example.com"
        active
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByAltText('滑块验证码背景')).toBeInTheDocument();
    expect(requestCaptcha).toHaveBeenCalledWith('register', 'user@example.com');
  });

  it('renders the image-code fallback', async () => {
    vi.mocked(requestCaptcha).mockResolvedValue({
      challengeId: 'challenge-2',
      mode: 'image',
      image: 'data:image/png;base64,code',
      width: 220,
      height: 72,
      pieceSize: 0,
      pieceY: 0,
      expiresInSeconds: 120,
    });

    render(
      <SliderCaptcha
        scope="login"
        account="user@example.com"
        active
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByAltText('图形验证码')).toBeInTheDocument();
    expect(screen.getByLabelText('图形验证码')).toBeInTheDocument();
  });

  it('does not request a challenge while inactive', async () => {
    vi.mocked(requestCaptcha).mockClear();
    render(
      <SliderCaptcha
        scope="login"
        account="user@example.com"
        active={false}
        onChange={vi.fn()}
      />,
    );
    await waitFor(() => expect(requestCaptcha).not.toHaveBeenCalled());
  });
});
