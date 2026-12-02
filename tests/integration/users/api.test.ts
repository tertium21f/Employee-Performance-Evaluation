import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, next, testDb } from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});

const { GET, POST } = await import('@/app/api/v1/users/route');

const APP = 'http://localhost:3000';
const db = testDb();
let roles: Record<string, string>;
const actors: Record<string, AuthContext> = {};
const roleCtx = (code: string) => actors[code]!;
const noParams = { params: Promise.resolve({}) };

beforeAll(async () => {
  roles = await ensureRoles(db);
  for (const r of DEFAULT_ROLES) actors[r.code] = await makeActor(db, r.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
  getSessionUser.mockReset();
});

describe('/api/v1/users', () => {
  it('401 without a session', async () => {
    getSessionUser.mockResolvedValue(null);
    expect((await GET(new Request(`${APP}/api/v1/users`), noParams)).status).toBe(401);
  });

  it.each(['SUPERVISOR', 'HR_ADMIN', 'APPROVER'])('403 for %s', async (code) => {
    getSessionUser.mockResolvedValue(roleCtx(code));
    expect((await GET(new Request(`${APP}/api/v1/users`), noParams)).status).toBe(403);
  });

  it('super admin can create a user', async () => {
    getSessionUser.mockResolvedValue(roleCtx('SUPER_ADMIN'));
    const res = await POST(
      new Request(`${APP}/api/v1/users`, {
        method: 'POST',
        headers: { origin: APP, 'content-type': 'application/json' },
        body: JSON.stringify({
          username: `api.${next()}`,
          displayName: 'API User',
          roleIds: [roles.SUPERVISOR],
          dataScope: 'ASSIGNED',
          departmentIds: [],
          password: 'Initial-Pass-1',
        }),
      }),
      noParams,
    );
    expect(res.status).toBe(201);
    expect((await res.json()).id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('400 with field details for an invalid body', async () => {
    getSessionUser.mockResolvedValue(roleCtx('SUPER_ADMIN'));
    const res = await POST(
      new Request(`${APP}/api/v1/users`, {
        method: 'POST',
        headers: { origin: APP },
        body: JSON.stringify({ username: 'x' }),
      }),
      noParams,
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.details.username).toBeDefined();
  });

  it('400 for an oversized page', async () => {
    getSessionUser.mockResolvedValue(roleCtx('SUPER_ADMIN'));
    expect((await GET(new Request(`${APP}/api/v1/users?pageSize=1000`), noParams)).status).toBe(
      400,
    );
  });

  it('lists users without password hashes', async () => {
    getSessionUser.mockResolvedValue(roleCtx('SUPER_ADMIN'));
    const res = await GET(new Request(`${APP}/api/v1/users?page=1&pageSize=5`), noParams);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toMatch(/passwordHash|argon2/);
    expect(JSON.parse(text)).toMatchObject({ meta: { page: 1, pageSize: 5 } });
  });
});
