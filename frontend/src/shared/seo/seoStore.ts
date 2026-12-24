import { useEffect } from 'react';

export type SeoOverride = {
  title?: string;
  description?: string;
  image?: string;
  canonicalPath?: string;
  robots?: string;
  type?: string;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
};

let currentOverride: SeoOverride | null = null;
const listeners = new Set<(override: SeoOverride | null) => void>();

export function setSeoOverride(override: SeoOverride | null) {
  currentOverride = override;
  listeners.forEach((listener) => listener(override));
}

export function subscribeSeo(listener: (override: SeoOverride | null) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSeoOverride() {
  return currentOverride;
}

export function useSeo(override: SeoOverride | null) {
  const key = JSON.stringify(override ?? null);

  useEffect(() => {
    setSeoOverride(override);
    return () => setSeoOverride(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
