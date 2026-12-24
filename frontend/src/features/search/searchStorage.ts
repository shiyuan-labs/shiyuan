const RECENT_SEARCHES_KEY = 'shiyuan_user_recent_searches';
const MAX_RECENT_SEARCHES = 10;

type RecentSearchStorageOptions = {
  /**
   * Optional storage namespace for future authenticated user isolation.
   * Omit it to preserve the existing guest key used before login.
   */
  scope?: string;
};

function getRecentSearchesKey(options: RecentSearchStorageOptions = {}) {
  const normalizedScope = options.scope?.trim();
  return normalizedScope ? `${RECENT_SEARCHES_KEY}:${normalizedScope}` : RECENT_SEARCHES_KEY;
}

function readRecentSearchesFromStorage(options: RecentSearchStorageOptions = {}): string[] {
  try {
    const rawValue = window.localStorage.getItem(getRecentSearchesKey(options));
    if (!rawValue) return [];

    const parsedValue: unknown = JSON.parse(rawValue);
    if (!Array.isArray(parsedValue)) return [];

    return parsedValue.filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
  } catch {
    return [];
  }
}

function writeRecentSearchesToStorage(searches: string[], options: RecentSearchStorageOptions = {}) {
  try {
    window.localStorage.setItem(getRecentSearchesKey(options), JSON.stringify(searches));
  } catch {
    // localStorage can be unavailable in private or blocked browser contexts.
  }
}

export function getRecentSearches(options: RecentSearchStorageOptions = {}) {
  return readRecentSearchesFromStorage(options);
}

export function saveRecentSearch(keyword: string, options: RecentSearchStorageOptions = {}) {
  const normalizedKeyword = keyword.trim();
  if (!normalizedKeyword) return;

  const recentSearches = readRecentSearchesFromStorage(options);
  const nextRecentSearches = [
    normalizedKeyword,
    ...recentSearches.filter((search) => search !== normalizedKeyword),
  ].slice(0, MAX_RECENT_SEARCHES);

  writeRecentSearchesToStorage(nextRecentSearches, options);
}

export function clearRecentSearches(options: RecentSearchStorageOptions = {}) {
  try {
    window.localStorage.removeItem(getRecentSearchesKey(options));
  } catch {
    // localStorage can be unavailable in private or blocked browser contexts.
  }
}
