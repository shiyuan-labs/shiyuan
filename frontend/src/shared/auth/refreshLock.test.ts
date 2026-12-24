import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearRefreshState, isDefinitiveAuthFailure, runWithRefreshLock } from './refreshLock';

describe('refreshLock', () => {
  afterEach(() => {
    window.localStorage.clear();
    clearRefreshState('test');
    vi.restoreAllMocks();
  });

  it('lets one tab refresh and skips immediate duplicate refreshes', async () => {
    const refresh = vi.fn().mockResolvedValue({ ok: true, expiresInSeconds: 1800 });

    const first = await runWithRefreshLock('test', refresh);
    const second = await runWithRefreshLock('test', refresh);

    expect(first.ok).toBe(true);
    expect(first.skipped).not.toBe(true);
    expect(second.ok).toBe(true);
    expect(second.skipped).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('does not mark failed refreshes as recent', async () => {
    const refresh = vi.fn().mockResolvedValue({ ok: false, status: 502 });

    await runWithRefreshLock('test', refresh);
    await runWithRefreshLock('test', refresh);

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('only treats 401 and 403 as definitive auth failures', () => {
    expect(isDefinitiveAuthFailure({ ok: false, status: 401 })).toBe(true);
    expect(isDefinitiveAuthFailure({ ok: false, status: 403 })).toBe(true);
    expect(isDefinitiveAuthFailure({ ok: false, status: 500 })).toBe(false);
    expect(isDefinitiveAuthFailure({ ok: false })).toBe(false);
  });
});
