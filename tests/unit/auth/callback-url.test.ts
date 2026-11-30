import { describe, expect, it } from 'vitest';
import { safeCallbackUrl } from '@/modules/auth/callback-url';

describe('safeCallbackUrl', () => {
  it('keeps an internal path with query', () => {
    expect(safeCallbackUrl('/periods?x=1')).toBe('/periods?x=1');
  });

  it.each([
    null,
    undefined,
    '',
    'https://evil.example',
    '//evil.example',
    '/\\evil',
    '\\\\evil',
    'javascript:alert(1)',
    '/login',
    '/login?callbackUrl=/x',
    ' /dashboard',
  ])('falls back to /dashboard for %j', (raw) => {
    expect(safeCallbackUrl(raw)).toBe('/dashboard');
  });
});
