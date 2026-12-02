import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: {} }));

describe('session cookies (Requirements §10: secure cookie configuration, expiration)', () => {
  it('uses Auth.js defaults: secure over https, httpOnly, SameSite=Lax; JWT lives at most 24h', async () => {
    vi.stubEnv('NEXTAUTH_URL', 'https://epe.company.local');
    vi.resetModules();
    const { authOptions } = await import('@/modules/auth/options');
    expect(authOptions.useSecureCookies).toBe(true);
    expect(authOptions.cookies).toBeUndefined(); // no override weakening the defaults
    expect(authOptions.session?.maxAge).toBeLessThanOrEqual(24 * 3600);
    // Auth.js errors go to the app's own page (its built-in /api/auth/error page is unstyled under the API CSP)
    expect(authOptions.pages).toMatchObject({ signIn: '/login', error: '/login' });
    // internal module (not in next-auth's exports map): load it by path to read the defaults in use
    const { defaultCookies } = createRequire(import.meta.url)(
      resolve('node_modules/next-auth/core/lib/cookie.js'),
    ) as { defaultCookies: (secure: boolean) => Record<string, { name: string; options: object }> };
    const session = defaultCookies(true).sessionToken!;
    expect(session.name).toBe('__Secure-next-auth.session-token');
    expect(session.options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
    });
    vi.unstubAllEnvs();
  });
});
