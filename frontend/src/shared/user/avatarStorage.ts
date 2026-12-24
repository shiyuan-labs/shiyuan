export const USER_AVATAR_STORAGE_PREFIX = 'shiyuan_user_avatar:';

export type StoredUserAvatar = {
  userId: number;
  avatarUrl: string;
};

export function getStoredUserAvatar(userId: number): string | undefined {
  try {
    return window.localStorage.getItem(`${USER_AVATAR_STORAGE_PREFIX}${userId}`) || undefined;
  } catch {
    return undefined;
  }
}

export function saveStoredUserAvatar({ userId, avatarUrl }: StoredUserAvatar) {
  try {
    window.localStorage.setItem(`${USER_AVATAR_STORAGE_PREFIX}${userId}`, avatarUrl);
  } catch {
    // Ignore restricted localStorage in private WebViews.
  }
}
