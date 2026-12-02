import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { ctxFor, makeActor, testDb } from '../helpers';
import { checkRoute, discoverRoutes, type Failure } from './routes';

let current: AuthContext | null = null;
vi.mock('@/modules/auth/session', () => ({
  getSessionUser: async () => current,
  requirePageUser: async () => {
    throw new Error('pages are not under test');
  },
}));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});

const db = testDb();
let users: { nobody: AuthContext; superAdmin: AuthContext };

beforeAll(async () => {
  const nobody = await makeActor(db, []);
  users = {
    nobody: { ...nobody, dataScope: 'ASSIGNED' },
    superAdmin: ctxFor(['system.all'], { userId: nobody.userId }),
  };
});
beforeEach(() => {
  process.env.APP_URL = 'http://localhost:3000';
});

describe('API authorization matrix (Requirements §10)', () => {
  const routes = discoverRoutes();

  it('finds every API route', () => {
    expect(routes.length).toBeGreaterThanOrEqual(80);
    expect(routes.map((r) => r.path)).toContain('/api/v1/evaluations/[id]/approve');
  });

  it('every route refuses anonymous users, users without permission, and foreign origins', async () => {
    const failures: Failure[] = [];
    for (const r of routes) {
      const mod = (await import(r.file)) as Record<string, unknown>;
      failures.push(...(await checkRoute(r, mod, (u) => (current = u), users)));
    }
    expect(failures).toEqual([]);
  }, 120_000);

  it('catches a route that forgot its permission even when its scope check answers 404 (final review I1)', async () => {
    const fixture = discoverRoutes(resolve('tests/integration/security/fixtures/api')).find(
      (r) => r.path === '/api/scoped/[id]',
    );
    const mod = (await import(fixture!.file)) as Record<string, unknown>;
    const failures = await checkRoute(fixture!, mod, (u) => (current = u), users);
    expect(failures.map((f) => f.expected)).toEqual(['403 without permission']);
  });

  it('catches a route that forgot withAuth (Review Focus 2)', async () => {
    const fixture = discoverRoutes(resolve('tests/integration/security/fixtures/api')).find(
      (r) => r.path === '/api/unguarded',
    );
    const mod = (await import(fixture!.file)) as Record<string, unknown>;
    const failures = await checkRoute(fixture!, mod, (u) => (current = u), users);
    expect(failures.map((f) => f.expected)).toEqual([
      '401 without a session',
      '403 without permission',
    ]);
  });
});
