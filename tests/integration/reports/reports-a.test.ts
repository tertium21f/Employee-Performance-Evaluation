import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { runReport } from '@/modules/reports/run';
import { ctxFor, ensureRoles, makeActor, testDb, uniqueCode } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from '../evaluations/world';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const route = await import('@/app/api/v1/reports/[type]/route');

const APP = 'http://localhost:3000';
const db = testDb();
let hr: AuthContext;
const get = (type: string, qs = '') =>
  route.GET(new Request(`${APP}/api/v1/reports/${type}?${qs}`), {
    params: Promise.resolve({ type }),
  });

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

describe('employee report', () => {
  it('one row per document, sorted with nulls last, paged', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 3 });
    const [a, b] = w.staff.map((s) => w.evaluationOf(s.id));
    await fillAndSubmit(db, w, a!, 5);
    await fillAndSubmit(db, w, b!, 3);
    const r = await runReport(db, hr, 'employee', {
      periodId: w.periodId,
      sort: 'finalScore',
      dir: 'desc',
      pageSize: '2',
    });
    expect(r.total).toBe(3);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]!.id).toBe(a);
    expect(r.rows[1]!.id).toBe(b);
    expect(r.columns.map((c) => c.key)).toContain('finalScore');
    const last = await runReport(db, hr, 'employee', {
      periodId: w.periodId,
      sort: 'finalScore',
      dir: 'asc',
      page: '2',
      pageSize: '2',
    });
    expect(last.rows[0]!.finalScore).toBeNull();
    expect(r.rows[0]).toMatchObject({
      departmentName: 'Warehouse',
      status: 'SUBMITTED',
      grade: expect.stringContaining('A+'),
    });

    await expect(runReport(db, hr, 'employee', { sort: 'password' })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { sort: expect.any(Array) },
    });
  });
});

describe('department report', () => {
  it('groups by department at evaluation time and follows the score basis', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[0]!.id));
    const other = await db.department.create({ data: { code: uniqueCode('D'), name: 'QA' } });
    await db.employee.update({ where: { id: w.staff[0]!.id }, data: { departmentId: other.id } });
    const r = await runReport(db, hr, 'department', { periodId: w.periodId });
    expect(r.rows).toEqual([
      expect.objectContaining({
        departmentName: 'Warehouse',
        total: 2,
        submitted: 1,
        approved: 0,
        completionRate: '50.00',
        count: 1,
        average: '100.00',
      }),
    ]);
    const approved = await runReport(db, hr, 'department', {
      periodId: w.periodId,
      approvedOnly: 'true',
    });
    expect(approved.basis).toBe('APPROVED');
    expect(approved.rows[0]).toMatchObject({ count: 0, average: null });
  });
});

describe('completion report', () => {
  it('one row per evaluator, scoped (Review Focus 1)', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[0]!.id));
    const r = await runReport(db, hr, 'completion', { periodId: w.periodId });
    expect(r.rows).toEqual([
      expect.objectContaining({
        evaluatorName: 'หัวหน้าคลัง',
        total: 2,
        notStarted: 1,
        awaitingApproval: 1,
        completionRate: '50.00',
        overdue: 0,
      }),
    ]);
    const deptHr = ctxFor(['report.view'], {
      userId: hr.userId,
      dataScope: 'DEPARTMENTS',
      departmentIds: [],
    });
    expect((await runReport(db, deptHr, 'completion', { periodId: w.periodId })).rows).toEqual([]);
    const inDept = { ...deptHr, departmentIds: [w.dept.id] };
    expect((await runReport(db, inDept, 'completion', { periodId: w.periodId })).rows).toHaveLength(
      1,
    );
  });
});

describe('grades report (Review Focus 4)', () => {
  it('follows the grading order and keeps empty bands', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[0]!.id));
    const r = await runReport(db, hr, 'grades', { periodId: w.periodId });
    expect(r.rows[0]).toMatchObject({ grade: 'A+', count: 1, percent: '100.00' });
    expect(r.rows[1]).toMatchObject({ grade: 'A', count: 0 });
  });
});

describe('reports API', () => {
  it('needs report.view, knows only listed types, returns the result', async () => {
    const w = await makeOpenWorld(db, hr);
    getSessionUser.mockResolvedValue(w.supervisorCtx);
    expect((await get('employee')).status).toBe(403);
    getSessionUser.mockResolvedValue(hr);
    expect((await get('xyz')).status).toBe(404);
    const ok = await get('employee', `periodId=${w.periodId}`);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.data).toMatchObject({ type: 'employee', total: 2, page: 1 });
    expect((await get('employee', 'sort=nope')).status).toBe(400);
  });
});
