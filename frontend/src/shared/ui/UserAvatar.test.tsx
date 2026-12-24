import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UserAvatar } from './UserAvatar';
import { getUserAvatarInitials } from '../user/avatarInitials';

describe('UserAvatar', () => {
  it('uses the first two Latin letters for default avatar initials', () => {
    expect(getUserAvatarInitials('demoUser')).toBe('DE');

    render(<UserAvatar name="demoUser" />);

    expect(screen.getByRole('img', { name: 'demoUser 的头像' })).toHaveTextContent('DE');
  });

  it('uses the first two Chinese characters for default avatar initials', () => {
    expect(getUserAvatarInitials('演示用户')).toBe('演示');

    render(<UserAvatar name="演示用户" />);

    expect(screen.getByRole('img', { name: '演示用户 的头像' })).toHaveTextContent('演示');
  });

  it('renders the level badge and the selected frame class', () => {
    const { container } = render(<UserAvatar name="demoUser" level={12} frameKey="vip-gold" isVip />);

    expect(screen.getByLabelText('等级 12')).toHaveTextContent('12');
    expect(container.querySelector('.user-avatar-shell')).toHaveClass('avatar-frame--vip-gold');
    expect(container.querySelector('.user-avatar-shell')).toHaveClass('user-avatar-shell--vip');
  });
});
