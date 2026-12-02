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

  it.each(['/\t/evil.example', '/\n/evil.example', '/\r/evil.example', '/\u0000/evil', '/a b'])(
    'rejects control characters and whitespace %j',
    (raw) => {
      expect(safeCallbackUrl(raw)).toBe('/dashboard');
    },
  );

  it('rejects a percent-encoded tab after URLSearchParams decoding', () => {
    const raw = new URLSearchParams('callbackUrl=/%09/evil.example').get('callbackUrl');
    expect(safeCallbackUrl(raw)).toBe('/dashboard');
  });

  it('never resolves to another origin', () => {
    for (const raw of ['/%2F/evil.example', '/./evil', '/admin/users#x']) {
      expect(new URL(safeCallbackUrl(raw), 'https://app.local').origin).toBe('https://app.local');
    }
  });
});
