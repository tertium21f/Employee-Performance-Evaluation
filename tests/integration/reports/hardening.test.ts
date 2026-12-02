import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { runReport } from '@/modules/reports/run';
import { ctxFor, ensureRoles, makeActor, testDb } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from '../evaluations/world';
import { addPeriodFor } from './world';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const exportRoute = await import('@/app/api/v1/reports/[type]/export.xlsx/route');
const optionsRoute = await import('@/app/api/v1/reports/filter-options/route');

const APP = 'http://localhost:3000';
const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
});
afterAll(async () => {
  await db.$disconnect();
});

describe('report hardening', () => {
  it('trend change is empty while the latest period has no score yet', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 1 });
    const second = await addPeriodFor(db, hr, w);
    await addPeriodFor(db, hr, w); // the latest period: assigned but not submitted yet
    const emp = w.staff[0]!.id;
    await fillAndSubmit(db, w, w.evaluationOf(emp), 3);
    await fillAndSubmit(db, w, second.evaluationOf(emp), 5);
    const scoped = ctxFor(['report.view'], {
      userId: hr.userId,
      dataScope: 'DEPARTMENTS',
      departmentIds: [w.dept.id],
    });
    const r = await runReport(db, scoped, 'trend', {});
    expect(r.rows[0]!.change).toBeNull();
  });

  it('the export audit leaves out filters the report ignores', async () => {
    const w = await makeOpenWorld(db, hr);
    getSessionUser.mockResolvedValue(hr);
    const res = await exportRoute.GET(
      new Request(`${APP}/api/v1/reports/trend/export.xlsx?periodId=${w.periodId}`),
      {
        params: Promise.resolve({ type: 'trend' }),
      },
    );
    expect(res.status).toBe(200);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: 'REPORT_EXPORT', userId: hr.userId },
      orderBy: { id: 'desc' },
    });
    expect(
      (audit.newValue as { filters: Record<string, unknown> }).filters.periodId,
    ).toBeUndefined();
  });

  it('filter options serve report-only users too', async () => {
    getSessionUser.mockResolvedValue(ctxFor(['report.view'], { userId: hr.userId }));
    expect(
      (await optionsRoute.GET(new Request(`${APP}/x`), { params: Promise.resolve({}) })).status,
    ).toBe(200);
    getSessionUser.mockResolvedValue(ctxFor(['evaluation.view'], { userId: hr.userId }));
    expect(
      (await optionsRoute.GET(new Request(`${APP}/x`), { params: Promise.resolve({}) })).status,
    ).toBe(403);
  });
});
