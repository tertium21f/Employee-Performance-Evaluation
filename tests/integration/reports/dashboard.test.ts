import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { approveEvaluation, beginReview } from '@/modules/evaluations/review';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { getDashboard } from '@/modules/reports/dashboard';
import { ensureRoles, makeActor, testDb } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from '../evaluations/world';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const dashboardRoute = await import('@/app/api/v1/dashboard/route');
const optionsRoute = await import('@/app/api/v1/reports/filter-options/route');

const APP = 'http://localhost:3000';
const db = testDb();
let hr: AuthContext;
const none = { params: Promise.resolve({}) };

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

describe('getDashboard', () => {
  it('counts, scores and grades for a period, with the approved-only basis', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[0]!.id));
    const d = await getDashboard(db, hr, { periodId: w.periodId });
    expect(d.periodId).toBe(w.periodId);
    expect(d.basis).toBe('SCORED');
    expect(d.counts).toMatchObject({
      total: 2,
      notStarted: 1,
      submitted: 1,
      awaitingApproval: 1,
      approved: 0,
      completionRate: '50.00',
    });
    expect(d.score.average).toBe('100.00');
    expect(d.grades.find((g) => g.code === 'A+')!.count).toBe(1);
    expect(d.departmentScores).toEqual([
      {
        departmentId: w.dept.id,
        departmentName: 'Warehouse',
        stats: expect.objectContaining({ average: '100.00' }),
      },
    ]);
    expect(d.departmentProgress[0]!.counts.total).toBe(2);

    const approvedOnly = await getDashboard(db, hr, { periodId: w.periodId, approvedOnly: 'true' });
    expect(approvedOnly.basis).toBe('APPROVED');
    expect(approvedOnly.score).toMatchObject({ count: 0, average: null });
    expect(approvedOnly.grades.every((g) => g.count === 0)).toBe(true);
  });

  it('picks the viewer’s latest open period when none is given; "all" means every period', async () => {
    const w = await makeOpenWorld(db, hr);
    expect((await getDashboard(db, w.supervisorCtx, {})).periodId).toBe(w.periodId);
    expect((await getDashboard(db, w.supervisorCtx, { periodId: 'all' })).periodId).toBeNull();
  });

  it('is empty, not broken, for a viewer with nothing in scope (Review Focus 3)', async () => {
    const nobody = { ...(await makeActor(db, ['dashboard.view'])), dataScope: 'ASSIGNED' as const };
    const d = await getDashboard(db, nobody, {});
    expect(d).toMatchObject({
      periodId: null,
      counts: { total: 0, completionRate: null },
      score: { count: 0, average: null },
      grades: [],
      overdue: [],
      departmentProgress: [],
      evaluatorProgress: [],
    });
  });

  it('a supervisor sees only themselves (Review Focus 1)', async () => {
    const w = await makeOpenWorld(db, hr);
    const other = await makeOpenWorld(db, hr);
    const d = await getDashboard(db, w.supervisorCtx, { periodId: w.periodId });
    expect(d.evaluatorProgress.map((e) => e.evaluatorUserId)).toEqual([w.supervisor.id]);
    const foreign = await getDashboard(db, w.supervisorCtx, {
      periodId: w.periodId,
      evaluatorUserId: other.supervisor.id,
    });
    expect(foreign.counts.total).toBe(0);
  });

  it('hidden scores stay hidden from the evaluator (Review Focus 2)', async () => {
    const w = await makeOpenWorld(db, hr);
    await db.evaluationPeriod.update({
      where: { id: w.periodId },
      data: { scoreVisibleToEvaluator: false },
    });
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[0]!.id));
    const d = await getDashboard(db, w.supervisorCtx, { periodId: w.periodId });
    expect(d.counts.submitted).toBe(1);
    expect(d.score.count).toBe(0);
    expect(d.grades.every((g) => g.count === 0)).toBe(true);
    expect(d.departmentScores.every((x) => x.stats.average === null)).toBe(true);
  });

  it('lists overdue work and who it waits for', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    const [a, b] = w.staff.map((s) => w.evaluationOf(s.id));
    await db.evaluationAssignment.updateMany({
      where: { evaluation: { id: a } },
      data: { dueDate: new Date('2026-01-10') },
    });
    await fillAndSubmit(db, w, b!);
    await db.evaluationPeriod.update({
      where: { id: w.periodId },
      data: { approvalDueDate: new Date('2026-01-20') },
    });
    const d = await getDashboard(db, hr, { periodId: w.periodId });
    const late = Object.fromEntries(d.overdue.map((o) => [o.id, o]));
    expect(late[a!]).toMatchObject({ waitingFor: 'EVALUATOR', due: '2026-01-10' });
    expect(late[a!]!.daysOverdue).toBeGreaterThan(0);
    expect(late[b!]).toMatchObject({ waitingFor: 'APPROVER', due: '2026-01-20' });
    expect(d.overdue[0]!.daysOverdue).toBeGreaterThanOrEqual(d.overdue[1]!.daysOverdue);
    expect(d.evaluatorProgress[0]!.overdue).toBe(2);
  });

  it('counts approved work', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const r = await beginReview(db, w.approverCtx, id);
    await approveEvaluation(db, w.approverCtx, id, { version: r.version });
    const d = await getDashboard(db, hr, { periodId: w.periodId, approvedOnly: 'true' });
    expect(d.counts.approved).toBe(1);
    expect(d.score.count).toBe(1);
  });
});

describe('dashboard API', () => {
  it('serves supervisors, refuses users without dashboard.view, rejects bad queries', async () => {
    const w = await makeOpenWorld(db, hr);
    getSessionUser.mockResolvedValue(w.supervisorCtx);
    const ok = await dashboardRoute.GET(new Request(`${APP}/api/v1/dashboard`), none);
    expect(ok.status).toBe(200);
    expect((await ok.json()).data.periodId).toBe(w.periodId);
    const opts = await optionsRoute.GET(new Request(`${APP}/api/v1/reports/filter-options`), none);
    expect((await opts.json()).data.evaluators).toHaveLength(1);
    const bad = await dashboardRoute.GET(new Request(`${APP}/api/v1/dashboard?year=abc`), none);
    expect(bad.status).toBe(400);

    getSessionUser.mockResolvedValue(await makeActor(db, ['evaluation.view']));
    expect((await dashboardRoute.GET(new Request(`${APP}/api/v1/dashboard`), none)).status).toBe(
      403,
    );
  });
});
