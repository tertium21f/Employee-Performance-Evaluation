import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  assignBulk,
  assignManual,
  autoAssign,
  cancelAssignment,
  listAssignments,
  listEvaluatorOptions,
  updateAssignment,
} from '@/modules/assignments/service';
import { addParticipants, replaceRules } from '@/modules/periods/setup';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, makePublishedTemplate, testDb } from '../helpers';
import { makeWorld } from './world';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

const join = (periodId: string, employeeIds: string[]) =>
  addParticipants(db, hr, periodId, { employeeIds });
const active = (periodId: string, employeeId: string) =>
  db.evaluationAssignment.findFirst({
    where: { periodId, employeeId, isCancelled: false },
    include: { evaluation: true },
  });
const setSelfApproval = (value: boolean) =>
  db.systemSetting.upsert({
    where: { key: 'workflow.allowSelfApproval' },
    create: { key: 'workflow.allowSelfApproval', value },
    update: { value },
  });

describe('autoAssign', () => {
  it('assigns from the primary supervisor, snapshots the evaluation and reports skipped people', async () => {
    const w = await makeWorld(db, hr);
    const noSupervisor = await w.employee('ไม่มีหัวหน้า');
    const bossWithoutUser = await w.employee('หัวหน้าไม่มีบัญชี');
    const underBoss = await w.employee('ลูกน้อง');
    await db.employeeSupervisor.create({
      data: { employeeId: underBoss.id, supervisorEmployeeId: bossWithoutUser.id, isPrimary: true },
    });
    await join(w.periodId, [w.staff[0]!.id, noSupervisor.id, underBoss.id]);

    const r = await autoAssign(db, hr, w.periodId, {});
    expect(r.created).toBe(1);
    expect(r.skipped.map((s) => [s.employeeId, s.reason]).sort()).toEqual(
      [
        [noSupervisor.id, 'NO_PRIMARY_SUPERVISOR'],
        [underBoss.id, 'SUPERVISOR_HAS_NO_USER'],
      ].sort(),
    );
    const a = (await active(w.periodId, w.staff[0]!.id))!;
    expect(a).toMatchObject({
      evaluatorUserId: w.supervisor.id,
      approverUserId: w.approver.id,
      templateVersionId: w.tpl.version.id,
    });
    expect(a.dueDate.toISOString().slice(0, 10)).toBe('2026-12-15');
    expect(a.evaluation).toMatchObject({
      status: 'PENDING',
      employeeCode: w.staff[0]!.employeeCode,
      employeeName: `${w.staff[0]!.firstName} ${w.staff[0]!.lastName}`,
      departmentName: 'Warehouse',
      positionName: 'Picker',
      evaluatorName: 'หัวหน้าคลัง',
      approverName: 'ผู้อนุมัติ',
      templateName: w.tpl.template.name,
      templateVersionNo: 1,
    });
    expect(
      await db.evaluationStatusHistory.count({
        where: { evaluationId: a.evaluation!.id, fromStatus: null, toStatus: 'PENDING' },
      }),
    ).toBe(1);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { recordId: a.id, action: 'ASSIGNMENT_CREATE' },
    });
    expect(audit.newValue).toMatchObject({ source: 'AUTO' });
  });

  it('never duplicates: repeated and concurrent runs create once; a cancelled one can be reassigned (Review Focus 2)', async () => {
    const w = await makeWorld(db, hr, { subordinates: 2 });
    await join(
      w.periodId,
      w.staff.map((e) => e.id),
    );
    const runs = await Promise.all([
      autoAssign(db, hr, w.periodId, {}),
      autoAssign(db, hr, w.periodId, {}),
    ]);
    expect(runs[0]!.created + runs[1]!.created).toBe(2);
    expect((await autoAssign(db, hr, w.periodId, {})).created).toBe(0);
    const a = (await active(w.periodId, w.staff[0]!.id))!;
    await cancelAssignment(db, hr, a.id, { version: a.version, reason: 'ย้ายแผนก' });
    expect((await autoAssign(db, hr, w.periodId, {})).created).toBe(1);
  });

  it('skips a supervisor whose user account is inactive (Review Focus 3)', async () => {
    const w = await makeWorld(db, hr, { subordinates: 1 });
    await db.user.update({ where: { id: w.supervisor.id }, data: { isActive: false } });
    await join(w.periodId, [w.staff[0]!.id]);
    const r = await autoAssign(db, hr, w.periodId, {});
    expect(r).toMatchObject({
      created: 0,
      skipped: [{ employeeId: w.staff[0]!.id, reason: 'SUPERVISOR_HAS_NO_USER' }],
    });
  });

  it('a supervisor account without evaluation permission is skipped with that reason; readiness agrees', async () => {
    const { checkReadiness } = await import('@/modules/periods/readiness');
    const w = await makeWorld(db, hr);
    await db.userRole.deleteMany({ where: { userId: w.supervisor.id } });
    await join(w.periodId, [w.staff[0]!.id]);
    const r = await autoAssign(db, hr, w.periodId, {});
    expect(r.skipped.map((s) => s.reason)).toEqual(['SUPERVISOR_NOT_EVALUATOR']);
    const ready = await checkReadiness(db, w.periodId);
    expect(ready.issues[0]!.message).toContain('ไม่มีสิทธิ์ประเมิน');
  });

  it('when the department approver is the evaluator, auto assigns without an approver (flagged by readiness)', async () => {
    const w = await makeWorld(db, hr);
    await setSelfApproval(false);
    await db.department.update({
      where: { id: w.dept.id },
      data: { defaultApproverUserId: w.supervisor.id },
    });
    await join(w.periodId, [w.staff[0]!.id]);
    expect((await autoAssign(db, hr, w.periodId, {})).created).toBe(1);
    expect((await active(w.periodId, w.staff[0]!.id))!.approverUserId).toBeNull();
  });

  it('picks the position rule over department and general rules; later rule changes keep the version (Review Focus 4)', async () => {
    const w = await makeWorld(db, hr);
    const [byDept, byPos] = [await makePublishedTemplate(db), await makePublishedTemplate(db)];
    await replaceRules(db, hr, w.periodId, {
      version: 2,
      rules: [
        { templateVersionId: w.tpl.version.id },
        { departmentId: w.dept.id, templateVersionId: byDept.version.id },
        { positionId: w.pos.id, templateVersionId: byPos.version.id },
      ],
    });
    await join(w.periodId, [w.staff[0]!.id]);
    await autoAssign(db, hr, w.periodId, {});
    expect((await active(w.periodId, w.staff[0]!.id))!.templateVersionId).toBe(byPos.version.id);
    await replaceRules(db, hr, w.periodId, { version: 3, rules: [] });
    expect((await active(w.periodId, w.staff[0]!.id))!.templateVersionId).toBe(byPos.version.id);
  });
});

describe('manual and bulk', () => {
  it('manual assign joins the employee, defaults template/approver and refuses duplicates', async () => {
    const w = await makeWorld(db, hr);
    const { id } = await assignManual(db, hr, {
      periodId: w.periodId,
      employeeId: w.staff[0]!.id,
      evaluatorUserId: w.supervisor.id,
    });
    const a = await db.evaluationAssignment.findUniqueOrThrow({ where: { id } });
    expect(a).toMatchObject({ templateVersionId: w.tpl.version.id, approverUserId: w.approver.id });
    expect(
      await db.periodParticipant.count({
        where: { periodId: w.periodId, employeeId: w.staff[0]!.id },
      }),
    ).toBe(1);
    await expect(
      assignManual(db, hr, {
        periodId: w.periodId,
        employeeId: w.staff[0]!.id,
        evaluatorUserId: w.supervisor.id,
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('refuses self-evaluation, users without evaluation.edit, and self-approval unless allowed (Review Focus 3)', async () => {
    const w = await makeWorld(db, hr, { subordinates: 2 });
    const own = await w.user('บัญชีพนักงาน', 'SUPERVISOR', w.staff[0]!.id);
    await expect(
      assignManual(db, hr, {
        periodId: w.periodId,
        employeeId: w.staff[0]!.id,
        evaluatorUserId: own.id,
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { evaluatorUserId: expect.any(Array) },
    });
    await expect(
      assignManual(db, hr, {
        periodId: w.periodId,
        employeeId: w.staff[1]!.id,
        evaluatorUserId: w.approver.id,
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { evaluatorUserId: expect.any(Array) },
    });
    // a supervisor who may also approve (APPROVER role) — self-approval depends on the setting
    const roles = await ensureRoles(db);
    await db.userRole.create({ data: { userId: w.supervisor.id, roleId: roles.APPROVER! } });
    await setSelfApproval(false);
    const args = {
      periodId: w.periodId,
      employeeId: w.staff[1]!.id,
      evaluatorUserId: w.supervisor.id,
      approverUserId: w.supervisor.id,
    };
    await expect(assignManual(db, hr, args)).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { approverUserId: expect.any(Array) },
    });
    await setSelfApproval(true);
    await expect(assignManual(db, hr, args)).resolves.toMatchObject({ id: expect.any(String) });
    await setSelfApproval(false);
  });

  it('bulk is all-or-nothing with per-employee errors', async () => {
    const w = await makeWorld(db, hr, { subordinates: 3 });
    await assignManual(db, hr, {
      periodId: w.periodId,
      employeeId: w.staff[2]!.id,
      evaluatorUserId: w.supervisor.id,
    });
    await expect(
      assignBulk(db, hr, {
        periodId: w.periodId,
        employeeIds: w.staff.map((e) => e.id),
        evaluatorUserId: w.supervisor.id,
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { [`employees.${w.staff[2]!.employeeCode}`]: expect.any(Array) },
    });
    expect(await db.evaluationAssignment.count({ where: { periodId: w.periodId } })).toBe(1);
    expect(
      await assignBulk(db, hr, {
        periodId: w.periodId,
        employeeIds: [w.staff[0]!.id, w.staff[1]!.id],
        evaluatorUserId: w.supervisor.id,
      }),
    ).toEqual({ created: 2 });
  });
});

describe('update and cancel', () => {
  it('changing the evaluator needs a reason and updates the snapshot', async () => {
    const w = await makeWorld(db, hr);
    const other = await w.user('หัวหน้าสำรอง', 'SUPERVISOR');
    const { id } = await assignManual(db, hr, {
      periodId: w.periodId,
      employeeId: w.staff[0]!.id,
      evaluatorUserId: w.supervisor.id,
    });
    await expect(
      updateAssignment(db, hr, id, { version: 1, evaluatorUserId: other.id }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { reason: expect.any(Array) },
    });
    await updateAssignment(db, hr, id, {
      version: 1,
      evaluatorUserId: other.id,
      reason: 'หัวหน้าเดิมลาคลอด',
    });
    const a = await db.evaluationAssignment.findUniqueOrThrow({
      where: { id },
      include: { evaluation: true },
    });
    expect(a).toMatchObject({ evaluatorUserId: other.id, version: 2 });
    expect(a.evaluation!.evaluatorName).toBe('หัวหน้าสำรอง');
    const audit = await db.auditLog.findFirstOrThrow({
      where: { recordId: id, action: 'ASSIGNMENT_UPDATE' },
    });
    expect(audit.reason).toBe('หัวหน้าเดิมลาคลอด');
    await expect(
      updateAssignment(db, hr, id, { version: 1, approverUserId: null }),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  });

  it('template override only while PENDING', async () => {
    const w = await makeWorld(db, hr);
    const other = await makePublishedTemplate(db);
    const { id } = await assignManual(db, hr, {
      periodId: w.periodId,
      employeeId: w.staff[0]!.id,
      evaluatorUserId: w.supervisor.id,
    });
    await db.evaluation.update({ where: { assignmentId: id }, data: { status: 'IN_PROGRESS' } });
    await expect(
      updateAssignment(db, hr, id, { version: 1, templateVersionId: other.version.id }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('cancel needs a reason, cancels the evaluation and records history; approved ones cannot be cancelled', async () => {
    const w = await makeWorld(db, hr, { subordinates: 2 });
    const { id } = await assignManual(db, hr, {
      periodId: w.periodId,
      employeeId: w.staff[0]!.id,
      evaluatorUserId: w.supervisor.id,
    });
    await expect(cancelAssignment(db, hr, id, { version: 1, reason: ' ' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await cancelAssignment(db, hr, id, { version: 1, reason: 'ลาออก' });
    const a = await db.evaluationAssignment.findUniqueOrThrow({
      where: { id },
      include: { evaluation: true },
    });
    expect(a).toMatchObject({ isCancelled: true, cancelReason: 'ลาออก' });
    expect(a.evaluation!.status).toBe('CANCELLED');
    expect(
      await db.evaluationStatusHistory.count({
        where: { evaluationId: a.evaluation!.id, toStatus: 'CANCELLED', reason: 'ลาออก' },
      }),
    ).toBe(1);

    const b = await assignManual(db, hr, {
      periodId: w.periodId,
      employeeId: w.staff[1]!.id,
      evaluatorUserId: w.supervisor.id,
    });
    await db.evaluation.update({ where: { assignmentId: b.id }, data: { status: 'APPROVED' } });
    await expect(cancelAssignment(db, hr, b.id, { version: 1, reason: 'x' })).rejects.toMatchObject(
      { code: 'CONFLICT' },
    );
  });

  it('a CLOSED period refuses every assignment change (Review Focus 1)', async () => {
    const w = await makeWorld(db, hr, { subordinates: 2 });
    await join(w.periodId, [w.staff[0]!.id]);
    const { id } = await assignManual(db, hr, {
      periodId: w.periodId,
      employeeId: w.staff[1]!.id,
      evaluatorUserId: w.supervisor.id,
    });
    await db.evaluationPeriod.update({ where: { id: w.periodId }, data: { status: 'CLOSED' } });
    const closed = { code: 'CONFLICT', message: 'รอบที่ปิดแล้วแก้ไขไม่ได้' };
    await expect(autoAssign(db, hr, w.periodId, {})).rejects.toMatchObject(closed);
    await expect(
      assignManual(db, hr, {
        periodId: w.periodId,
        employeeId: w.staff[0]!.id,
        evaluatorUserId: w.supervisor.id,
      }),
    ).rejects.toMatchObject(closed);
    await expect(
      updateAssignment(db, hr, id, { version: 1, approverUserId: null }),
    ).rejects.toMatchObject(closed);
    await expect(cancelAssignment(db, hr, id, { version: 1, reason: 'x' })).rejects.toMatchObject(
      closed,
    );
  });
});

describe('lists', () => {
  it('lists assignments within the actor scope and offers evaluators with evaluation.edit', async () => {
    const [a, b] = [await makeWorld(db, hr), await makeWorld(db, hr)];
    await assignManual(db, hr, {
      periodId: a.periodId,
      employeeId: a.staff[0]!.id,
      evaluatorUserId: a.supervisor.id,
    });
    await assignManual(db, hr, {
      periodId: b.periodId,
      employeeId: b.staff[0]!.id,
      evaluatorUserId: b.supervisor.id,
    });
    const scoped = { ...hr, dataScope: 'DEPARTMENTS' as const, departmentIds: [a.dept.id] };
    const { items } = await listAssignments(db, scoped, {});
    expect(items.map((i) => i.employeeId)).toContain(a.staff[0]!.id);
    expect(items.map((i) => i.employeeId)).not.toContain(b.staff[0]!.id);
    const options = await listEvaluatorOptions(db);
    expect(options.map((o) => o.id)).toContain(a.supervisor.id);
    expect(options.map((o) => o.id)).not.toContain(a.approver.id);
  });
});

describe('final review fixes — approvers', () => {
  it('the approver cannot be the evaluated employee (I1)', async () => {
    const { checkReadiness } = await import('@/modules/periods/readiness');
    const w = await makeWorld(db, hr, { subordinates: 2 });
    const own = await w.user('บัญชีของพนักงาน', 'APPROVER', w.staff[0]!.id);
    await expect(
      assignManual(db, hr, {
        periodId: w.periodId,
        employeeId: w.staff[0]!.id,
        evaluatorUserId: w.supervisor.id,
        approverUserId: own.id,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { approverUserId: expect.any(Array) } });
    // department default approver is the employee's own account → auto leaves it empty
    await db.department.update({
      where: { id: w.dept.id },
      data: { defaultApproverUserId: own.id },
    });
    await join(w.periodId, [w.staff[0]!.id]);
    expect((await autoAssign(db, hr, w.periodId, {})).created).toBe(1);
    expect((await active(w.periodId, w.staff[0]!.id))!.approverUserId).toBeNull();
    // an existing assignment that points at the employee's own account is flagged
    const a = (await active(w.periodId, w.staff[0]!.id))!;
    await db.evaluationAssignment.update({ where: { id: a.id }, data: { approverUserId: own.id } });
    const r = await checkReadiness(db, w.periodId);
    expect(r.issues.map((i) => i.code)).toContain('SELF_APPROVAL');
  });

  it('an inactive default approver: auto assigns without approver and readiness agrees (I2)', async () => {
    const { checkReadiness } = await import('@/modules/periods/readiness');
    const w = await makeWorld(db, hr);
    await db.user.update({ where: { id: w.approver.id }, data: { isActive: false } });
    await join(w.periodId, [w.staff[0]!.id]);
    expect(await autoAssign(db, hr, w.periodId, {})).toMatchObject({ created: 1, skipped: [] });
    expect((await active(w.periodId, w.staff[0]!.id))!.approverUserId).toBeNull();
    expect((await checkReadiness(db, w.periodId)).issues.map((i) => i.code)).toEqual([
      'NO_APPROVER',
    ]);
  });

  it('an approver without evaluation.approve is refused, skipped by auto and flagged by readiness (I3)', async () => {
    const { checkReadiness } = await import('@/modules/periods/readiness');
    const w = await makeWorld(db, hr, { subordinates: 2 });
    const notApprover = await w.user('หัวหน้าอีกคน', 'SUPERVISOR');
    await expect(
      assignManual(db, hr, {
        periodId: w.periodId,
        employeeId: w.staff[0]!.id,
        evaluatorUserId: w.supervisor.id,
        approverUserId: notApprover.id,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { approverUserId: expect.any(Array) } });
    await db.department.update({
      where: { id: w.dept.id },
      data: { defaultApproverUserId: notApprover.id },
    });
    await join(w.periodId, [w.staff[0]!.id]);
    await autoAssign(db, hr, w.periodId, {});
    const a = (await active(w.periodId, w.staff[0]!.id))!;
    expect(a.approverUserId).toBeNull();
    await db.evaluationAssignment.update({
      where: { id: a.id },
      data: { approverUserId: notApprover.id },
    });
    const r = await checkReadiness(db, w.periodId);
    expect(r.issues).toEqual([
      expect.objectContaining({
        code: 'NO_APPROVER',
        message: expect.stringContaining('ไม่มีสิทธิ์อนุมัติ'),
      }),
    ]);
  });

  it('the approver can change only before review starts (I6)', async () => {
    const w = await makeWorld(db, hr);
    const other = await w.user('ผู้อนุมัติใหม่', 'APPROVER');
    const { id } = await assignManual(db, hr, {
      periodId: w.periodId,
      employeeId: w.staff[0]!.id,
      evaluatorUserId: w.supervisor.id,
    });
    await db.evaluation.update({ where: { assignmentId: id }, data: { status: 'APPROVED' } });
    await expect(
      updateAssignment(db, hr, id, { version: 1, approverUserId: other.id }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await db.evaluation.update({ where: { assignmentId: id }, data: { status: 'SUBMITTED' } });
    await updateAssignment(db, hr, id, { version: 1, approverUserId: other.id });
    expect(
      (await db.evaluation.findUniqueOrThrow({ where: { assignmentId: id } })).approverName,
    ).toBe('ผู้อนุมัติใหม่');
  });
});
