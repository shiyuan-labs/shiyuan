import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';

const css = readFileSync('src/shared/design/tokens.css', 'utf8');

describe('design tokens', () => {
  it('contains the 拾源 semantic palette', () => {
    expect(css).toContain('--action: #e11d2e');
    expect(css).toContain('--surface-0: var(--gray-050)');
    expect(css).toContain('--text-primary: var(--gray-950)');
    expect(css).toContain('--radius-sm: 14px');
    expect(css).toContain('--dur-fast: 150ms');
    expect(css).toContain('--dur-base: 220ms');
  });

  it('no longer ships the old cream / green / gold brand tokens', () => {
    expect(css).not.toContain('--color-brand: #123C3A');
    expect(css).not.toContain('--color-page: #F7F4EE');
    expect(css).not.toContain('--color-member-gold: #B8893B');
  });
});
