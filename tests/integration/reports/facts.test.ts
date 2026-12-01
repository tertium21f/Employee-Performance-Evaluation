import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelAssignment } from '@/modules/assignments/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { gradeOrderFor, loadFacts, loadFilterOptions } from '@/modules/reports/facts';
import { ctxFor, ensureRoles, makeActor, testDb, uniqueCode } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from '../evaluations/world';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

describe('loadFacts', () => {
  it('lists the period documents, without cancelled ones or draft periods', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 3 });
    const [a, b, c] = w.staff.map((s) => w.evaluationOf(s.id));
    await fillAndSubmit(db, w, a!);
    const assignment = await db.evaluationAssignment.findFirstOrThrow({
      where: { evaluation: { id: c! } },
    });
    await cancelAssignment(db, hr, assignment.id, { version: assignment.version, reason: 'ลาออก' });

    const facts = await loadFacts(
      db,
      hr,
      { periodId: w.periodId, approvedOnly: false },
      { sections: true },
    );
    expect(facts.map((f) => f.id).sort()).toEqual([a, b].sort());
    const fa = facts.find((f) => f.id === a)!;
    expect(fa).toMatchObject({
      status: 'SUBMITTED',
      periodId: w.periodId,
      periodYear: 2026,
      periodStatus: 'OPEN',
      departmentId: w.dept.id,
      departmentName: 'Warehouse',
      evaluatorUserId: w.supervisor.id,
      evaluatorName: 'หัวหน้าคลัง',
      scoreVisible: true,
      templateVersionNo: 1,
    });
    expect(fa.finalScore).not.toBeNull();
    expect(fa.sections.length).toBeGreaterThan(0);
    expect(fa.sections[0]).toMatchObject({ title: expect.any(String), weight: expect.any(String) });
    expect(fa.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const draft = await makeOpenWorld(db, hr, { open: false });
    expect(await loadFacts(db, hr, { periodId: draft.periodId, approvedOnly: false })).toEqual([]);
  });

  it('filters by snapshot department, evaluator, status and year', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    const a = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, a);
    const other = await db.department.create({ data: { code: uniqueCode('D'), name: 'QA' } });
    await db.employee.update({ where: { id: w.staff[0]!.id }, data: { departmentId: other.id } });

    const base = { periodId: w.periodId, approvedOnly: false };
    expect(await loadFacts(db, hr, { ...base, departmentId: w.dept.id })).toHaveLength(2);
    expect(await loadFacts(db, hr, { ...base, departmentId: other.id })).toHaveLength(0);
    expect(await loadFacts(db, hr, { ...base, evaluatorUserId: w.supervisor.id })).toHaveLength(2);
    expect((await loadFacts(db, hr, { ...base, status: 'SUBMITTED' })).map((f) => f.id)).toEqual([
      a,
    ]);
    expect(await loadFacts(db, hr, { ...base, year: 2025 })).toHaveLength(0);
  });

  it('keeps users inside their scope (Review Focus 1)', async () => {
    const w1 = await makeOpenWorld(db, hr);
    const w2 = await makeOpenWorld(db, hr);
    const mine = await loadFacts(db, w1.supervisorCtx, { approvedOnly: false });
    expect(mine.every((f) => f.evaluatorUserId === w1.supervisor.id)).toBe(true);
    expect(mine.length).toBeGreaterThan(0);
    expect(
      await loadFacts(db, w1.supervisorCtx, { periodId: w2.periodId, approvedOnly: false }),
    ).toEqual([]);

    const opts = await loadFilterOptions(db, w1.supervisorCtx);
    expect(opts.evaluators).toEqual([{ id: w1.supervisor.id, name: 'หัวหน้าคลัง' }]);
    expect(opts.departments).toEqual([{ id: w1.dept.id, name: 'Warehouse' }]);
    expect(opts.periods.map((p) => p.id)).toEqual([w1.periodId]);
    expect(opts.years).toEqual([2026]);

    const noDept = ctxFor(['dashboard.view'], {
      userId: hr.userId,
      dataScope: 'DEPARTMENTS',
      departmentIds: [],
    });
    expect(await loadFacts(db, noDept, { periodId: w1.periodId, approvedOnly: false })).toEqual([]);
  });

  it('hides scores from the evaluator when the period hides them (Review Focus 2)', async () => {
    const w = await makeOpenWorld(db, hr);
    await db.evaluationPeriod.update({
      where: { id: w.periodId },
      data: { scoreVisibleToEvaluator: false },
    });
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const [sup] = await loadFacts(db, w.supervisorCtx, {
      periodId: w.periodId,
      approvedOnly: false,
    });
    expect(sup).toMatchObject({
      scoreVisible: false,
      finalScore: null,
      gradeCode: null,
      sections: [],
    });
    const [forHr] = await loadFacts(
      db,
      hr,
      { periodId: w.periodId, approvedOnly: false },
      { sections: true },
    );
    expect(forHr!.finalScore).not.toBeNull();
  });

  it('orders grades from the highest band (gradeOrderFor)', async () => {
    const w = await makeOpenWorld(db, hr);
    const facts = await loadFacts(db, hr, { periodId: w.periodId, approvedOnly: false });
    const order = await gradeOrderFor(db, facts);
    expect(order.length).toBeGreaterThan(1);
    expect(order[0]!.code).toBe('A+');
    expect(order.findIndex((g) => g.code === 'A+')).toBeLessThan(
      order.findIndex((g) => g.code === 'A'),
    );
  });
});
