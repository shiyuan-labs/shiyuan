import { useEffect, useState } from 'react';

export type Theme = 'paper' | 'night';

const STORAGE_KEY = 'shiyuan-theme';

function readTheme(): Theme {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (value === 'night' || value === 'paper') {
      return value;
    }
  } catch {
    // ignore private mode / disabled storage
  }
  return 'paper';
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  return {
    theme,
    setTheme,
    toggleTheme: () => setTheme((current) => (current === 'paper' ? 'night' : 'paper')),
  };
}
