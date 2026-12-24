import { useState } from 'react';
import { getUserAvatarInitials } from '../user/avatarInitials';
import './UserAvatar.css';

type UserAvatarProps = {
  name: string;
  avatarUrl?: string;
  className?: string;
  level?: number;
  frameKey?: string;
  isVip?: boolean;
  showLevel?: boolean;
};

function normalizeFrameKey(frameKey?: string) {
  return (frameKey ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
}

export function UserAvatar({
  name,
  avatarUrl,
  className,
  level,
  frameKey,
  isVip = false,
  showLevel = true,
}: UserAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const label = `${name} 的头像`;
  const classes = className ? `user-avatar ${className}` : 'user-avatar';
  const safeFrameKey = normalizeFrameKey(frameKey);
  const withLevel = Boolean(showLevel && level && level > 0);

  const avatar = avatarUrl ? (
    <span className={`${classes} user-avatar--image`}>
      <span className="user-avatar__fallback" aria-hidden="true">{getUserAvatarInitials(name)}</span>
      {!imageFailed ? (
        <img
          className="user-avatar__image"
          src={avatarUrl}
          alt={label}
          onError={() => setImageFailed(true)}
        />
      ) : null}
    </span>
  ) : (
    <span className={classes} role="img" aria-label={label}>
      {getUserAvatarInitials(name)}
    </span>
  );

  if (!safeFrameKey && !withLevel) {
    return avatar;
  }

  const shellClasses = [
    'user-avatar-shell',
    safeFrameKey ? `user-avatar-shell--framed avatar-frame--${safeFrameKey}` : '',
    isVip ? 'user-avatar-shell--vip' : '',
    withLevel ? 'user-avatar-shell--leveled' : '',
  ].filter(Boolean).join(' ');

  return (
    <span className={shellClasses}>
      {avatar}
      {withLevel ? (
        <span className="user-avatar__level" aria-label={`等级 ${level}`} title={`等级 ${level}`}>
          {level}
        </span>
      ) : null}
    </span>
  );
}
