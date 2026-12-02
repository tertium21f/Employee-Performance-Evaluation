import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listHistory } from '@/modules/evaluations/history';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ctxFor, ensureRoles, makeActor, testDb, uniqueCode } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from './world';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

describe('listHistory', () => {
  it('lists submitted work only, never PENDING', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    const [a, b] = w.staff.map((s) => w.evaluationOf(s.id));
    await fillAndSubmit(db, w, a!);
    const r = await listHistory(db, hr, { periodId: w.periodId });
    expect(r.items.map((i) => i.id)).toEqual([a]);
    expect(r.items[0]).toMatchObject({
      status: 'SUBMITTED',
      periodYear: 2026,
      templateVersionNo: 1,
      approvedAt: null,
    });
    expect(r.items[0]!.finalScore).not.toBeNull();
    expect(r.items.map((i) => i.id)).not.toContain(b);
  });

  it('shows the values at evaluation time after master data changes (Review Focus 4)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const before = (await listHistory(db, hr, { periodId: w.periodId })).items[0]!;

    const dept2 = await db.department.create({ data: { code: uniqueCode('D'), name: 'QA' } });
    const pos2 = await db.position.create({
      data: { code: uniqueCode('P'), name: 'Inspector', departmentId: dept2.id },
    });
    await db.employee.update({
      where: { id: w.staff[0]!.id },
      data: { departmentId: dept2.id, positionId: pos2.id, firstName: 'ชื่อใหม่' },
    });
    await db.department.update({ where: { id: w.dept.id }, data: { name: 'Renamed' } });
    await db.position.update({ where: { id: w.pos.id }, data: { name: 'Renamed' } });
    await db.user.update({ where: { id: w.supervisor.id }, data: { displayName: 'ชื่อใหม่' } });

    const after = (await listHistory(db, hr, { periodId: w.periodId })).items[0]!;
    expect(after).toEqual(before);
    expect(after).toMatchObject({
      departmentName: 'Warehouse',
      positionName: 'Picker',
      evaluatorName: 'หัวหน้าคลัง',
    });
    expect(after.employeeName).toContain('พนักงาน1');

    // department filter follows the department at evaluation time
    expect(
      (await listHistory(db, hr, { departmentId: w.dept.id })).items.map((i) => i.id),
    ).toContain(id);
    expect(
      (await listHistory(db, hr, { departmentId: dept2.id })).items.map((i) => i.id),
    ).not.toContain(id);
  });

  it('supervisors see only what they evaluated; scores hidden when the period hides them (Review Focus 5)', async () => {
    const w = await makeOpenWorld(db, hr);
    await db.evaluationPeriod.update({
      where: { id: w.periodId },
      data: { scoreVisibleToEvaluator: false },
    });
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const w2 = await makeOpenWorld(db, hr);
    const other = w2.evaluationOf(w2.staff[0]!.id);
    await fillAndSubmit(db, w2, other);

    const mine = await listHistory(db, w.supervisorCtx, {});
    expect(mine.items.map((i) => i.id)).toContain(id);
    expect(mine.items.map((i) => i.id)).not.toContain(other);
    const item = mine.items.find((i) => i.id === id)!;
    expect(item).toMatchObject({ finalScore: null, gradeCode: null, gradeLabel: null });

    const forApprover = (await listHistory(db, w.approverCtx, {})).items.find((i) => i.id === id)!;
    expect(forApprover.finalScore).not.toBeNull();
  });

  it('department-scoped HR sees only its departments', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const scoped = ctxFor(['evaluation.view'], {
      userId: hr.userId,
      dataScope: 'DEPARTMENTS',
      departmentIds: [],
    });
    expect((await listHistory(db, scoped, {})).items.map((i) => i.id)).not.toContain(id);
    const inDept = { ...scoped, departmentIds: [w.dept.id] };
    expect((await listHistory(db, inDept, {})).items.map((i) => i.id)).toContain(id);
  });

  it('searches by code or name and paginates', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const e = await db.evaluation.findUniqueOrThrow({ where: { id } });
    const r = await listHistory(db, hr, { search: e.employeeCode, pageSize: 1 });
    expect(r.items.map((i) => i.id)).toEqual([id]);
    expect(r.total).toBe(1);
  });
});
