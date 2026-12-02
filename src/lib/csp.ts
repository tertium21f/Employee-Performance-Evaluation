/** Content Security Policy (Design §13, D-76). Pure: used by src/proxy.ts on every page request. */

export function newNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString('base64');
}

/**
 * Scripts only with the request's nonce ('strict-dynamic' lets Next's own chunks load).
 * Styles allow 'unsafe-inline': Radix, Recharts and sonner set style attributes, which nonces
 * cannot cover; script injection stays blocked.
 */
export function pageCsp(nonce: string, o: { dev: boolean; https: boolean }): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${o.dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(o.https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

export const API_CSP = "default-src 'none'; frame-ancestors 'none'";
