import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES, PERMISSIONS } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, testDb } from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});

const { PATCH } = await import('@/app/api/v1/roles/[id]/route');
const permissionsRoute = await import('@/app/api/v1/permissions/route');

const APP = 'http://localhost:3000';
const db = testDb();
const actors: Record<string, AuthContext> = {};
let roles: Record<string, string>;

beforeAll(async () => {
  roles = await ensureRoles(db);
  for (const r of DEFAULT_ROLES) actors[r.code] = await makeActor(db, r.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
});

describe('roles API', () => {
  it('approver cannot change role permissions', async () => {
    getSessionUser.mockResolvedValue(actors.APPROVER!);
    const res = await PATCH(
      new Request(`${APP}/api/v1/roles/x`, {
        method: 'PATCH',
        headers: { origin: APP },
        body: JSON.stringify({ permissionCodes: ['system.all'] }),
      }),
      { params: Promise.resolve({ id: roles.APPROVER! }) },
    );
    expect(res.status).toBe(403);
  });

  it('super admin gets the full permission catalog', async () => {
    getSessionUser.mockResolvedValue(actors.SUPER_ADMIN!);
    const res = await permissionsRoute.GET(new Request(`${APP}/api/v1/permissions`), {
      params: Promise.resolve({}),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).data).toHaveLength(PERMISSIONS.length);
  });
});
