import { useEffect, useState } from 'react';

export type ReopenPolicy = 'navigation' | 'refresh' | 'session' | 'delay' | 'never';

export type ReopenableItem = {
  id: number | string;
  reopenPolicy?: string;
  reopenDelaySeconds?: number;
};

function read(storage: Storage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: Storage | null, key: string, value: string) {
  try {
    storage?.setItem(key, value);
  } catch {
    // Ignore storage restrictions; the item still closes for this render.
  }
}

export function reopenPolicyOf(item: ReopenableItem): ReopenPolicy {
  const value = item.reopenPolicy;
  return value === 'never' || value === 'session' || value === 'delay' || value === 'refresh' || value === 'navigation'
    ? value
    : 'navigation';
}

export function useReopenDismissal(viewKey: string, items: ReopenableItem[] = [], namespace = 'generic') {
  const [navigationClosed, setNavigationClosed] = useState<Set<string>>(() => new Set());
  const [refreshClosed, setRefreshClosed] = useState<Set<string>>(() => new Set());
  const [now, setNow] = useState(() => Date.now());
  const prefix = `shiyuan_${namespace}_closed_`;

  useEffect(() => {
    setNavigationClosed(new Set());
  }, [viewKey]);

  useEffect(() => {
    const delays = items
      .filter((item) => reopenPolicyOf(item) === 'delay')
      .map((item) => {
        const closedAt = Number(read(window.localStorage, `${prefix}delay_${item.id}`) ?? 0);
        if (!Number.isFinite(closedAt) || closedAt <= 0) return null;
        const remaining = closedAt + Math.max(1, item.reopenDelaySeconds ?? 1800) * 1000 - Date.now();
        return remaining > 0 ? remaining : null;
      })
      .filter((remaining): remaining is number => remaining !== null);
    if (delays.length === 0) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(...delays) + 50);
    return () => window.clearTimeout(timer);
  }, [items, now, prefix]);

  function isClosed(item: ReopenableItem) {
    const policy = reopenPolicyOf(item);
    if (policy === 'never') return read(window.localStorage, `${prefix}never_${item.id}`) === '1';
    if (policy === 'session') return read(window.sessionStorage, `${prefix}session_${item.id}`) === '1';
    if (policy === 'refresh') return refreshClosed.has(String(item.id));
    if (policy === 'navigation') return navigationClosed.has(String(item.id));

    const closedAt = Number(read(window.localStorage, `${prefix}delay_${item.id}`) ?? 0);
    if (!Number.isFinite(closedAt) || closedAt <= 0) return false;
    const delaySeconds = Math.max(1, item.reopenDelaySeconds ?? 1800);
    return now < closedAt + delaySeconds * 1000;
  }

  function close(item: ReopenableItem) {
    const policy = reopenPolicyOf(item);
    if (policy === 'never') write(window.localStorage, `${prefix}never_${item.id}`, '1');
    else if (policy === 'session') write(window.sessionStorage, `${prefix}session_${item.id}`, '1');
    else if (policy === 'delay') write(window.localStorage, `${prefix}delay_${item.id}`, String(Date.now()));
    else if (policy === 'refresh') setRefreshClosed((current) => new Set(current).add(String(item.id)));
    else setNavigationClosed((current) => new Set(current).add(String(item.id)));
    setNow(Date.now());
  }

  return { isClosed, close };
}
