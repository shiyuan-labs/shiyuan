import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearRecentSearches, getRecentSearches, saveRecentSearch } from './searchStorage';

describe('searchStorage', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('saves unique recent keywords newest first', () => {
    saveRecentSearch('源码');
    saveRecentSearch('会员');
    saveRecentSearch('源码');

    expect(getRecentSearches()).toEqual(['源码', '会员']);
  });

  it('trims keywords and ignores blank input', () => {
    saveRecentSearch('  源码  ');
    saveRecentSearch('   ');
    saveRecentSearch('\n\t');

    expect(getRecentSearches()).toEqual(['源码']);
  });

  it('clears recent searches', () => {
    saveRecentSearch('源码');
    saveRecentSearch('会员');

    clearRecentSearches();

    expect(getRecentSearches()).toEqual([]);
  });

  it('isolates recent searches by optional scope while preserving the default key', () => {
    saveRecentSearch('游客');
    saveRecentSearch('用户A', { scope: 'user-a' });
    saveRecentSearch('用户B', { scope: 'user-b' });

    expect(getRecentSearches()).toEqual(['游客']);
    expect(getRecentSearches({ scope: 'user-a' })).toEqual(['用户A']);
    expect(getRecentSearches({ scope: 'user-b' })).toEqual(['用户B']);
    expect(window.localStorage.getItem('shiyuan_user_recent_searches')).toBe(JSON.stringify(['游客']));
    expect(window.localStorage.getItem('shiyuan_user_recent_searches:user-a')).toBe(JSON.stringify(['用户A']));

    clearRecentSearches({ scope: 'user-a' });

    expect(getRecentSearches()).toEqual(['游客']);
    expect(getRecentSearches({ scope: 'user-a' })).toEqual([]);
    expect(getRecentSearches({ scope: 'user-b' })).toEqual(['用户B']);
  });

  it('returns empty array when localStorage contains invalid data', () => {
    window.localStorage.setItem('shiyuan_user_recent_searches', '{bad json');

    expect(getRecentSearches()).toEqual([]);
  });

  it('does not throw when localStorage is unavailable', () => {
    const blockedStorage = {
      getItem: () => {
        throw new DOMException('localStorage is blocked', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('localStorage is blocked', 'SecurityError');
      },
      removeItem: () => {
        throw new DOMException('localStorage is blocked', 'SecurityError');
      },
    } as unknown as Storage;
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: blockedStorage,
    });

    try {
      expect(() => saveRecentSearch('源码')).not.toThrow();
      expect(getRecentSearches()).toEqual([]);
      expect(() => clearRecentSearches()).not.toThrow();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, 'localStorage', originalDescriptor);
      } else {
        delete (window as { localStorage?: Storage }).localStorage;
      }
    }
  });
});
