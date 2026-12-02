import { readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { AuthContext } from '@/modules/rbac/policy';

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export type Method = (typeof METHODS)[number];
export interface RouteModule {
  file: string;
  path: string;
  params: string[];
}

/** Routes nobody needs to be signed in for. */
export const PUBLIC_ROUTES = ['/api/auth/[...nextauth]', '/api/health'];
/** Routes where being signed in is enough — each with its reason. */
export const SESSION_ONLY_ROUTES: Record<string, string> = {
  '/api/v1/me/password': 'every user changes their own password (also while it must be changed)',
  '/api/v1/settings/logo':
    'GET shows the company logo to every signed-in user; POST/DELETE need settings.edit',
};

/** Every route.ts under `root` (default: the app's API) — new routes are covered automatically. */
export function discoverRoutes(root = resolve('src/app/api')): RouteModule[] {
  const out: RouteModule[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name === 'route.ts') {
        const rel = relative(root, dir).split(sep).join('/');
        out.push({
          file: full,
          path: `/api/${rel}`.replace(/\/$/, ''),
          params: [...rel.matchAll(/\[(?:\.\.\.)?([^\]]+)\]/g)].map((m) => m[1]!),
        });
      }
    }
  };
  walk(root);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

const PARAM_VALUES: Record<string, string> = { type: 'employee', code: 'DEFAULT', revisionNo: '1' };
export const paramsFor = (r: RouteModule) =>
  Object.fromEntries(
    r.params.map((p) => [p, PARAM_VALUES[p] ?? '01900000-0000-7000-8000-000000000001']),
  );

type Handler = (
  req: Request,
  route: { params: Promise<Record<string, string>> },
) => Promise<Response>;

export async function call(
  mod: Record<string, unknown>,
  r: RouteModule,
  method: Method,
  origin = 'http://localhost:3000',
): Promise<number> {
  return (await callFull(mod, r, method, origin)).status;
}

/** status plus the error code from the JSON body, when there is one */
export async function callFull(
  mod: Record<string, unknown>,
  r: RouteModule,
  method: Method,
  origin = 'http://localhost:3000',
): Promise<{ status: number; code: string | null }> {
  const handler = mod[method] as Handler | undefined;
  if (!handler) return { status: -1, code: null };
  const body = method === 'GET' || method === 'DELETE' ? undefined : '{}';
  const res = await handler(
    new Request(`http://localhost:3000${r.path}`, {
      method,
      headers: { origin, 'content-type': 'application/json' },
      body,
    }),
    { params: Promise.resolve(paramsFor(r)) },
  );
  const json = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
  return { status: res.status, code: json?.error?.code ?? null };
}

export interface Failure {
  route: string;
  method: Method;
  status: number;
  expected: string;
}

/**
 * Runs one route through the three cases; `setUser` switches the mocked session.
 * Returns every case that did not answer as required (Requirements §10).
 */
export async function checkRoute(
  r: RouteModule,
  mod: Record<string, unknown>,
  setUser: (u: AuthContext | null) => void,
  users: { nobody: AuthContext; superAdmin: AuthContext },
): Promise<Failure[]> {
  const failures: Failure[] = [];
  if (PUBLIC_ROUTES.includes(r.path)) return failures;
  for (const method of METHODS) {
    if (!mod[method]) continue;
    setUser(null);
    const anon = await call(mod, r, method);
    if (anon !== 401)
      failures.push({ route: r.path, method, status: anon, expected: '401 without a session' });

    const sessionOnly =
      r.path in SESSION_ONLY_ROUTES && (method === 'GET' || r.path === '/api/v1/me/password');
    if (!sessionOnly) {
      // exactly 403 FORBIDDEN: withAuth checks the permission before the handler runs, so a 404
      // here means the route relied on its own scope check and forgot its permission (final review I1)
      setUser(users.nobody);
      const s = await callFull(mod, r, method);
      if (s.status !== 403 || s.code !== 'FORBIDDEN')
        failures.push({
          route: r.path,
          method,
          status: s.status,
          expected: '403 without permission',
        });
    }
    if (method !== 'GET') {
      setUser(users.superAdmin);
      const s = await call(mod, r, method, 'https://evil.example');
      if (s !== 403)
        failures.push({ route: r.path, method, status: s, expected: '403 for a foreign Origin' });
    }
  }
  return failures;
}
