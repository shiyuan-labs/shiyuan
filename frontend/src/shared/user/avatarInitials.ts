export function getUserAvatarInitials(name: string) {
  const normalized = name.trim();
  if (!normalized) {
    return '用户';
  }

  const firstTwo = Array.from(normalized).slice(0, 2).join('');
  return /^[a-z]+$/i.test(firstTwo) ? firstTwo.toUpperCase() : firstTwo;
}
