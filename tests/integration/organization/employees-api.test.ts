import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, makeEmployee, next, testDb } from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});

const list = await import('@/app/api/v1/employees/route');
const item = await import('@/app/api/v1/employees/[id]/route');
const sups = await import('@/app/api/v1/employees/[id]/supervisors/route');
const lookups = await import('@/app/api/v1/lookups/organization/route');

const APP = 'http://localhost:3000';
const db = testDb();
const actors: Record<string, AuthContext> = {};
const none = { params: Promise.resolve({}) };
const post = (path: string, body: unknown) =>
  new Request(`${APP}${path}`, {
    method: 'POST',
    headers: { origin: APP },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  await ensureRoles(db);
  for (const r of DEFAULT_ROLES) actors[r.code] = await makeActor(db, r.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
});

describe('employees API', () => {
  it('403 for a supervisor listing employees', async () => {
    getSessionUser.mockResolvedValue(actors.SUPERVISOR!);
    expect((await list.GET(new Request(`${APP}/api/v1/employees`), none)).status).toBe(403);
  });

  it('HR creates an employee', async () => {
    const base = await makeEmployee(db);
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    const res = await list.POST(
      post('/api/v1/employees', {
        employeeCode: `API-${next()}`.slice(0, 30),
        firstName: 'ก',
        lastName: 'ข',
        departmentId: base.departmentId,
        positionId: base.positionId,
        startDate: '2024-01-01',
        status: 'ACTIVE',
      }),
      none,
    );
    expect(res.status).toBe(201);
  });

  it('a department-scoped user gets 404 for another department', async () => {
    const [mine, other] = [await makeEmployee(db), await makeEmployee(db)];
    getSessionUser.mockResolvedValue({
      ...actors.HR_ADMIN!,
      dataScope: 'DEPARTMENTS',
      departmentIds: [mine.departmentId],
    });
    const res = await item.GET(new Request(`${APP}/x`), {
      params: Promise.resolve({ id: other.id }),
    });
    expect(res.status).toBe(404);
    const ok = await item.GET(new Request(`${APP}/x`), {
      params: Promise.resolve({ id: mine.id }),
    });
    expect(ok.status).toBe(200);
  });

  it('malformed id → 404', async () => {
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    expect(
      (await item.GET(new Request(`${APP}/x`), { params: Promise.resolve({ id: 'abc' }) })).status,
    ).toBe(404);
  });

  it('supervisor cycle → 400 VALIDATION', async () => {
    const [a, b] = [await makeEmployee(db), await makeEmployee(db)];
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    const r1 = await sups.POST(post('/x', { supervisorEmployeeId: a.id, isPrimary: true }), {
      params: Promise.resolve({ id: b.id }),
    });
    expect(r1.status).toBe(204);
    const r2 = await sups.POST(post('/x', { supervisorEmployeeId: b.id, isPrimary: true }), {
      params: Promise.resolve({ id: a.id }),
    });
    expect(r2.status).toBe(400);
    expect((await r2.json()).error.code).toBe('VALIDATION');
  });

  it('pageSize 1000 → 400', async () => {
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    expect(
      (await list.GET(new Request(`${APP}/api/v1/employees?pageSize=1000`), none)).status,
    ).toBe(400);
  });

  it('lookups return active departments and positions', async () => {
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    const res = await lookups.GET(new Request(`${APP}/api/v1/lookups/organization`), none);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(Array.isArray(body.data.departments)).toBe(true);
    expect(Array.isArray(body.data.positions)).toBe(true);
  });
});
