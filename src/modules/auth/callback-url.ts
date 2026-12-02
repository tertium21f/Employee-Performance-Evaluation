const FALLBACK = '/dashboard';
const BASE = 'http://callback.invalid';
// Control characters, whitespace and backslashes are stripped or reinterpreted by URL parsers
// (e.g. "/\t/evil" becomes "//evil"), so any of them makes the value unsafe.
const UNSAFE = /[\u0000- \u007f\\]/;

/** Only same-site absolute paths are allowed after login (prevents open redirects). */
export function safeCallbackUrl(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || UNSAFE.test(raw)) return FALLBACK;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return FALLBACK;
  }
  if (url.origin !== BASE) return FALLBACK;
  if (url.pathname === '/login' || url.pathname.startsWith('/login/')) return FALLBACK;
  return `${url.pathname}${url.search}${url.hash}`;
}
