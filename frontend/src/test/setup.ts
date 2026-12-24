// Node 26 + jsdom 29 can expose no localStorage when the Node
// --localstorage-file flag is absent. Provide an in-memory implementation so
// browser-storage tests remain deterministic.
if (typeof window !== 'undefined' && !window.localStorage) {
  const createStorage = () => {
    const store = new Map<string, string>();
    return {
      get length() { return store.size; },
      clear: () => store.clear(),
      getItem: (key: string) => store.get(key) ?? null,
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => { store.delete(key); },
      setItem: (key: string, value: string) => { store.set(key, String(value)); },
    };
  };
  Object.defineProperty(window, 'localStorage', { value: createStorage(), configurable: true });
  Object.defineProperty(window, 'sessionStorage', { value: createStorage(), configurable: true });
}

import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Page components read their copy from the page-config API. The real app wraps
// everything in a QueryClientProvider, but individual page tests render the
// page directly. Provide a test-only client here so those tests exercise the
// page instead of failing on a missing provider.
const testQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: Number.POSITIVE_INFINITY,
    },
  },
});

vi.mock('@testing-library/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@testing-library/react')>();

  function wrap(ui: React.ReactNode) {
    return React.createElement(QueryClientProvider, { client: testQueryClient }, ui);
  }

  function render(ui: React.ReactNode, options?: Parameters<typeof actual.render>[1]) {
    const result = actual.render(wrap(ui), options);
    const rerender = result.rerender;
    result.rerender = (nextUi: React.ReactNode) => rerender(wrap(nextUi));
    return result;
  }

  return { ...actual, render };
});

afterEach(() => {
  testQueryClient.clear();
});
