import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { autoAssign, cancelAssignment } from '@/modules/assignments/service';
import {
  archivePeriod,
  closePeriod,
  extendPeriod,
  openPeriod,
  reopenPeriod,
} from '@/modules/periods/lifecycle';
import { getPeriod, updatePeriod } from '@/modules/periods/periods';
import { checkReadiness } from '@/modules/periods/readiness';
import { addParticipants, replaceRules } from '@/modules/periods/setup';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, testDb } from '../helpers';
import { makeWorld } from '../assignments/world';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

const v = async (id: string) => (await getPeriod(db, id)).version;

/** A period whose participants are all assigned with an approver → ready. */
async function readyWorld(n = 1) {
  const w = await makeWorld(db, hr, { subordinates: n });
  await addParticipants(db, hr, w.periodId, { employeeIds: w.staff.map((e) => e.id) });
  await autoAssign(db, hr, w.periodId, {});
  return w;
}

describe('checkReadiness', () => {
  it('lists every blocking problem per employee with a Thai message (Review Focus 3)', async () => {
    const w = await makeWorld(db, hr, { subordinates: 3 });
    const noBoss = await w.employee('ไม่มีหัวหน้า');
    await addParticipants(db, hr, w.periodId, {
      employeeIds: [...w.staff.map((e) => e.id), noBoss.id],
    });
    await autoAssign(db, hr, w.periodId, {});
    // staff[1]: no approver; staff[2]: evaluator deactivated after assignment
    const a1 = await db.evaluationAssignment.findFirstOrThrow({
      where: { periodId: w.periodId, employeeId: w.staff[1]!.id },
    });
    await db.evaluationAssignment.update({ where: { id: a1.id }, data: { approverUserId: null } });
    const other = await w.user('หัวหน้าชั่วคราว', 'SUPERVISOR');
    const a2 = await db.evaluationAssignment.findFirstOrThrow({
      where: { periodId: w.periodId, employeeId: w.staff[2]!.id },
    });
    await db.evaluationAssignment.update({
      where: { id: a2.id },
      data: { evaluatorUserId: other.id },
    });
    await db.user.update({ where: { id: other.id }, data: { isActive: false } });

    const r = await checkReadiness(db, w.periodId);
    expect(r.ready).toBe(false);
    expect(r.summary).toEqual({ participants: 4, assigned: 3 });
    const byCode = Object.fromEntries(
      r.issues.map((i) => [`${i.code}:${i.employeeCode}`, i.message]),
    );
    expect(byCode[`NOT_ASSIGNED:${noBoss.employeeCode}`]).toContain('ไม่มีหัวหน้าหลัก');
    expect(byCode[`NO_APPROVER:${w.staff[1]!.employeeCode}`]).toMatch(/[ก-๙]/);
    expect(byCode[`EVALUATOR_INACTIVE:${w.staff[2]!.employeeCode}`]).toMatch(/[ก-๙]/);
    expect(r.issues.some((i) => i.employeeCode === w.staff[0]!.employeeCode)).toBe(false);
  });

  it('flags an assignment whose template version was archived (Review Focus 4)', async () => {
    const w = await readyWorld();
    await db.templateVersion.update({
      where: { id: w.tpl.version.id },
      data: { status: 'ARCHIVED' },
    });
    const r = await checkReadiness(db, w.periodId);
    expect(r.issues.map((i) => i.code)).toContain('TEMPLATE_NOT_PUBLISHED');
  });

  it('a period without participants is not ready; a participant auto-assign could cover is NOT_ASSIGNED/NOT_RUN', async () => {
    const w = await makeWorld(db, hr);
    expect((await checkReadiness(db, w.periodId)).issues.map((i) => i.code)).toEqual([
      'NO_PARTICIPANTS',
    ]);
    await addParticipants(db, hr, w.periodId, { employeeIds: [w.staff[0]!.id] });
    const r = await checkReadiness(db, w.periodId);
    expect(r.issues).toEqual([
      expect.objectContaining({ code: 'NOT_ASSIGNED', employeeCode: w.staff[0]!.employeeCode }),
    ]);
    expect(r.issues[0]!.message).toContain('Auto Assign');
  });
});

describe('lifecycle', () => {
  it('open is refused while not ready, then opens and pins the grading scale and score visibility', async () => {
    const w = await makeWorld(db, hr);
    await addParticipants(db, hr, w.periodId, { employeeIds: [w.staff[0]!.id] });
    await expect(
      openPeriod(db, hr, w.periodId, { version: await v(w.periodId) }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { issues: expect.any(Array) },
    });
    expect((await getPeriod(db, w.periodId)).status).toBe('DRAFT');
    await autoAssign(db, hr, w.periodId, {});
    await openPeriod(db, hr, w.periodId, { version: await v(w.periodId) });
    const p = await getPeriod(db, w.periodId);
    const latest = await db.gradingScaleVersion.findFirstOrThrow({
      where: { scale: { code: 'DEFAULT' } },
      orderBy: { versionNo: 'desc' },
    });
    expect(p).toMatchObject({
      status: 'OPEN',
      gradingScaleVersionId: latest.id,
      scoreVisibleToEvaluator: true,
    });
    expect(
      await db.auditLog.count({ where: { recordId: w.periodId, action: 'PERIOD_OPEN' } }),
    ).toBe(1);
  });

  it('close makes everything read-only; reopen needs a reason; archive only from CLOSED (Review Focus 1)', async () => {
    const w = await readyWorld();
    await openPeriod(db, hr, w.periodId, { version: await v(w.periodId) });
    await expect(
      archivePeriod(db, hr, w.periodId, { version: await v(w.periodId) }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await closePeriod(db, hr, w.periodId, { version: await v(w.periodId) });
    const closed = { code: 'CONFLICT', message: 'รอบที่ปิดแล้วแก้ไขไม่ได้' };
    await expect(
      updatePeriod(db, hr, w.periodId, { version: await v(w.periodId), name: 'x' }),
    ).rejects.toMatchObject(closed);
    await expect(
      replaceRules(db, hr, w.periodId, { version: await v(w.periodId), rules: [] }),
    ).rejects.toMatchObject(closed);
    await expect(addParticipants(db, hr, w.periodId, { allActive: true })).rejects.toMatchObject(
      closed,
    );
    await expect(autoAssign(db, hr, w.periodId, {})).rejects.toMatchObject(closed);
    await expect(
      extendPeriod(db, hr, w.periodId, {
        version: await v(w.periodId),
        dueDate: '2026-12-20',
        reason: 'x',
      }),
    ).rejects.toMatchObject(closed);

    await expect(
      reopenPeriod(db, hr, w.periodId, { version: await v(w.periodId), reason: '' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await reopenPeriod(db, hr, w.periodId, {
      version: await v(w.periodId),
      reason: 'แก้ผลประเมินที่ผิด',
    });
    expect((await getPeriod(db, w.periodId)).status).toBe('OPEN');
    const audit = await db.auditLog.findFirstOrThrow({
      where: { recordId: w.periodId, action: 'PERIOD_REOPEN' },
    });
    expect(audit.reason).toBe('แก้ผลประเมินที่ผิด');

    await closePeriod(db, hr, w.periodId, { version: await v(w.periodId) });
    await archivePeriod(db, hr, w.periodId, { version: await v(w.periodId) });
    expect((await getPeriod(db, w.periodId)).status).toBe('ARCHIVED');
    await expect(
      reopenPeriod(db, hr, w.periodId, { version: await v(w.periodId), reason: 'x' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('extend validates dates and moves active assignments (Review Focus 5)', async () => {
    const w = await readyWorld(2);
    const draftExtend = extendPeriod(db, hr, w.periodId, {
      version: await v(w.periodId),
      dueDate: '2026-12-20',
      reason: 'x',
    });
    await expect(draftExtend).rejects.toMatchObject({
      code: 'CONFLICT',
      message: expect.stringContaining('รอบร่าง'),
    });
    await openPeriod(db, hr, w.periodId, { version: await v(w.periodId) });
    const cancelled = await db.evaluationAssignment.findFirstOrThrow({
      where: { periodId: w.periodId, employeeId: w.staff[1]!.id },
    });
    await cancelAssignment(db, hr, cancelled.id, { version: cancelled.version, reason: 'ลาออก' });

    const ver = await v(w.periodId);
    await expect(
      extendPeriod(db, hr, w.periodId, { version: ver, dueDate: '2026-12-10', reason: 'x' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { dueDate: expect.any(Array) },
    });
    await expect(
      extendPeriod(db, hr, w.periodId, { version: ver, dueDate: '2027-01-05', reason: 'x' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { approvalDueDate: expect.any(Array) },
    });
    await expect(
      extendPeriod(db, hr, w.periodId, { version: ver, dueDate: '2026-12-22' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { reason: expect.any(Array) },
    });
    await extendPeriod(db, hr, w.periodId, {
      version: ver,
      dueDate: '2026-12-22',
      reason: 'ช่วงปีใหม่',
    });
    expect((await getPeriod(db, w.periodId)).dueDate).toBe('2026-12-22');
    const rows = await db.evaluationAssignment.findMany({ where: { periodId: w.periodId } });
    const due = Object.fromEntries(
      rows.map((r) => [r.employeeId, r.dueDate.toISOString().slice(0, 10)]),
    );
    expect(due[w.staff[0]!.id]).toBe('2026-12-22');
    expect(due[w.staff[1]!.id]).toBe('2026-12-15');
    const audit = await db.auditLog.findFirstOrThrow({
      where: { recordId: w.periodId, action: 'PERIOD_EXTEND' },
    });
    expect(audit.reason).toBe('ช่วงปีใหม่');
    expect(audit.previousValue).toMatchObject({ dueDate: '2026-12-15' });
    expect(audit.newValue).toMatchObject({ dueDate: '2026-12-22' });
  });
});

describe('final review fixes — periods', () => {
  it('an assignment never lands in a period after it was closed (I4)', async () => {
    const { assignManual } = await import('@/modules/assignments/service');
    const w = await makeWorld(db, hr, { subordinates: 2 });
    await addParticipants(db, hr, w.periodId, { employeeIds: [w.staff[0]!.id] });
    await autoAssign(db, hr, w.periodId, {});
    await openPeriod(db, hr, w.periodId, { version: await v(w.periodId) });
    const ver = await v(w.periodId);
    // hold the period lock so both writers queue behind it
    const hold = db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`period:${w.periodId}`}))`;
      await new Promise((r) => setTimeout(r, 400));
    });
    await new Promise((r) => setTimeout(r, 50));
    const [assign, close] = await Promise.allSettled([
      assignManual(db, hr, {
        periodId: w.periodId,
        employeeId: w.staff[1]!.id,
        evaluatorUserId: w.supervisor.id,
      }),
      closePeriod(db, hr, w.periodId, { version: ver }),
    ]);
    await hold;
    expect(close.status).toBe('fulfilled');
    if (assign.status === 'fulfilled') {
      const created = await db.evaluationAssignment.findUniqueOrThrow({
        where: { id: assign.value.id },
      });
      const closed = await db.auditLog.findFirstOrThrow({
        where: { recordId: w.periodId, action: 'PERIOD_CLOSE' },
      });
      expect(created.createdAt.getTime()).toBeLessThanOrEqual(closed.createdAt.getTime());
    } else {
      expect(assign.reason).toMatchObject({ code: 'CONFLICT' });
    }
  });

  it('changing the due date of a DRAFT period moves its assignments (I5)', async () => {
    const w = await readyWorld();
    await updatePeriod(db, hr, w.periodId, { version: await v(w.periodId), dueDate: '2026-12-05' });
    const a = await db.evaluationAssignment.findFirstOrThrow({ where: { periodId: w.periodId } });
    expect(a.dueDate.toISOString().slice(0, 10)).toBe('2026-12-05');
  });

  it('a department-scoped viewer does not see names outside their scope in readiness (I7)', async () => {
    const w = await makeWorld(db, hr);
    const noBoss = await w.employee('ไม่มีหัวหน้า');
    await addParticipants(db, hr, w.periodId, { employeeIds: [noBoss.id] });
    const scoped = {
      ...hr,
      dataScope: 'DEPARTMENTS' as const,
      departmentIds: ['0190a0b0-0000-7000-8000-000000000999'],
    };
    const r = await checkReadiness(db, w.periodId, scoped);
    expect(r.ready).toBe(false);
    expect(JSON.stringify(r.issues)).not.toContain(noBoss.employeeCode);
    expect(r.issues[0]!.message).toContain('นอกขอบเขต');
  });
});
