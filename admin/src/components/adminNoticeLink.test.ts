import { describe, expect, it } from 'vitest';
import { adminTaskPath } from './adminNoticeLink';

describe('adminTaskPath', () => {
  it('turns an old absolute admin link into a same-origin path', () => {
    expect(adminTaskPath('https://src.best/admin/unban-appeals'))
      .toBe('/admin/unban-appeals');
  });

  it('keeps relative admin paths and query strings', () => {
    expect(adminTaskPath('/admin/tickets?status=Open'))
      .toBe('/admin/tickets?status=Open');
  });

  it('rejects external links that are not admin paths', () => {
    expect(adminTaskPath('https://example.com/promo')).toBeUndefined();
  });

  it('rejects executable schemes', () => {
    expect(adminTaskPath('javascript:alert(1)')).toBeUndefined();
    expect(adminTaskPath('data:text/html,<script>alert(1)</script>')).toBeUndefined();
  });
});
