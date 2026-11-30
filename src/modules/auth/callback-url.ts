const FALLBACK = '/dashboard';

/** Only same-site absolute paths are allowed after login (prevents open redirects). */
export function safeCallbackUrl(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/')) return FALLBACK;
  if (raw.startsWith('//') || raw.startsWith('/\\')) return FALLBACK;
  if (raw.includes('\\')) return FALLBACK;
  const path = raw.split(/[?#]/)[0] ?? '';
  if (path === '/login' || path.startsWith('/login/')) return FALLBACK;
  return raw;
}
