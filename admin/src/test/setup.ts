// Node 26 + jsdom can expose no localStorage when the Node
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

if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
}
