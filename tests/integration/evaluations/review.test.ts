import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelAssignment, updateAssignment } from '@/modules/assignments/service';
import { saveDraft } from '@/modules/evaluations/draft';
import {
  approveEvaluation,
  beginReview,
  reopenEvaluation,
  returnEvaluation,
} from '@/modules/evaluations/review';
import { submitEvaluation } from '@/modules/evaluations/submit';
import { closePeriod } from '@/modules/periods/lifecycle';
import { getPeriod } from '@/modules/periods/periods';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ctxFor, ensureRoles, makeActor, testDb } from '../helpers';
import { makeOpenWorld } from './world';

const db = testDb();
let hr: AuthContext;
type World = Awaited<ReturnType<typeof makeOpenWorld>>;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

const SUMMARY = { strengths: 'ตรงต่อเวลา', improvements: 'การสื่อสาร', developmentPlan: 'อบรม WMS' };

async function questionsOf(id: string) {
  const e = await db.evaluation.findUniqueOrThrow({ where: { id }, include: { assignment: true } });
  return db.templateQuestion.findMany({
    where: { section: { templateVersionId: e.assignment.templateVersionId } },
    orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
    include: { options: { orderBy: { sortOrder: 'asc' } } },
  });
}

/** Saves every question at `level` (1–5) and submits; returns the evaluation id. */
async function fill(w: World, id: string, level: number) {
  const qs = await questionsOf(id);
  const e = await db.evaluation.findUniqueOrThrow({ where: { id } });
  await saveDraft(db, w.supervisorCtx, id, {
    version: e.version,
    answers: qs.map((q) => ({ templateQuestionId: q.id, optionId: q.options[level - 1]!.id })),
    summary: SUMMARY,
  });
  await submitEvaluation(db, w.supervisorCtx, id, { version: e.version + 1 });
}

async function submitted(w: World, level = 5) {
  const id = w.evaluationOf(w.staff[0]!.id);
  await fill(w, id, level);
  return id;
}
const versionOf = async (id: string) =>
  (await db.evaluation.findUniqueOrThrow({ where: { id } })).version;
async function underReview(w: World) {
  const id = await submitted(w);
  await beginReview(db, w.approverCtx, id);
  return id;
}
async function approved(w: World) {
  const id = await underReview(w);
  await approveEvaluation(db, w.approverCtx, id, { version: await versionOf(id) });
  return id;
}

describe('beginReview', () => {
  it('moves SUBMITTED to UNDER_REVIEW once for the assigned approver', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await submitted(w);
    const r = await beginReview(db, w.approverCtx, id);
    expect(r.status).toBe('UNDER_REVIEW');
    const again = await beginReview(db, w.approverCtx, id);
    expect(again).toEqual(r);
    const history = await db.evaluationStatusHistory.findMany({
      where: { evaluationId: id, toStatus: 'UNDER_REVIEW' },
    });
    expect(history).toHaveLength(1);
    expect(history[0]!.actorUserId).toBe(w.approver.id);
  });

  it('leaves the status alone for anyone else', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await submitted(w);
    expect((await beginReview(db, w.supervisorCtx, id)).status).toBe('SUBMITTED');
    expect((await beginReview(db, hr, id)).status).toBe('SUBMITTED');
  });
});

describe('approveEvaluation', () => {
  it('approves, records approver, review, history and audit, then locks the document', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await underReview(w);
    const version = await versionOf(id);
    const r = await approveEvaluation(db, w.approverCtx, id, { version });
    expect(r.version).toBe(version + 1);
    const e = await db.evaluation.findUniqueOrThrow({ where: { id } });
    expect(e.status).toBe('APPROVED');
    expect(e.approvedById).toBe(w.approver.id);
    expect(e.approvedAt).not.toBeNull();
    expect(
      await db.evaluationReview.count({ where: { evaluationId: id, action: 'APPROVE' } }),
    ).toBe(1);
    expect(
      await db.evaluationStatusHistory.count({ where: { evaluationId: id, toStatus: 'APPROVED' } }),
    ).toBe(1);
    expect(await db.auditLog.count({ where: { action: 'EVALUATION_APPROVE', recordId: id } })).toBe(
      1,
    );

    // locked: no draft, submit or assignment change
    await expect(
      saveDraft(db, w.supervisorCtx, id, { version: e.version, answers: [], summary: SUMMARY }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      submitEvaluation(db, w.supervisorCtx, id, { version: e.version }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    const a = await db.evaluationAssignment.findUniqueOrThrow({ where: { id: e.assignmentId } });
    await expect(
      cancelAssignment(db, hr, a.id, { version: a.version, reason: 'x' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('only the assigned approver may approve (D-56)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await underReview(w);
    const version = await versionOf(id);
    const other = await makeActor(db, ['evaluation.view', 'evaluation.approve']);
    await expect(
      approveEvaluation(db, { ...other, dataScope: 'ASSIGNED' }, id, { version }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(approveEvaluation(db, w.supervisorCtx, id, { version })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const hrApprover = ctxFor([...hr.permissions, 'evaluation.approve'], { userId: hr.userId });
    await expect(approveEvaluation(db, hrApprover, id, { version })).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'เฉพาะผู้อนุมัติที่ได้รับมอบหมาย',
    });
  });

  it('a second approve with the same version, or approve racing return, succeeds once', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await underReview(w);
    const version = await versionOf(id);
    await approveEvaluation(db, w.approverCtx, id, { version });
    await expect(approveEvaluation(db, w.approverCtx, id, { version })).rejects.toMatchObject({
      code: expect.stringMatching(/CONFLICT/),
    });
    expect(await db.evaluationReview.count({ where: { evaluationId: id } })).toBe(1);

    const w2 = await makeOpenWorld(db, hr);
    const id2 = await underReview(w2);
    const v2 = await versionOf(id2);
    const results = await Promise.allSettled([
      approveEvaluation(db, w2.approverCtx, id2, { version: v2 }),
      returnEvaluation(db, w2.approverCtx, id2, { version: v2, reason: 'แก้' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.evaluationReview.count({ where: { evaluationId: id2 } })).toBe(1);
  });

  it('refuses when the period is closed', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await underReview(w);
    const version = await versionOf(id);
    await closePeriod(db, hr, w.periodId, { version: (await getPeriod(db, w.periodId)).version });
    await expect(approveEvaluation(db, w.approverCtx, id, { version })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'รอบการประเมินปิดแล้ว',
    });
  });

  it('cannot approve a document that is still SUBMITTED (review must begin first)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await submitted(w);
    await expect(
      approveEvaluation(db, w.approverCtx, id, { version: await versionOf(id) }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe('returnEvaluation', () => {
  it('requires a reason', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await underReview(w);
    await expect(
      returnEvaluation(db, w.approverCtx, id, { version: await versionOf(id), reason: '  ' }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { reason: expect.any(Array) } });
  });

  it('keeps a RETURN revision, clears scores, keeps answers and summary', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await underReview(w);
    const before = await db.evaluation.findUniqueOrThrow({ where: { id } });
    await returnEvaluation(db, w.approverCtx, id, {
      version: before.version,
      reason: 'คะแนนสูงเกินจริง',
    });
    const e = await db.evaluation.findUniqueOrThrow({
      where: { id },
      include: { answers: true, sectionScores: true },
    });
    expect(e.status).toBe('RETURNED');
    expect(e.finalScore).toBeNull();
    expect(e.gradeCode).toBeNull();
    expect(e.scoreBreakdown).toBeNull();
    expect(e.sectionScores).toHaveLength(0);
    expect(e.answers.length).toBeGreaterThan(0);
    expect(e.answers.every((a) => a.optionId && a.normalizedScore === null)).toBe(true);
    expect(e.strengths).toBe(SUMMARY.strengths);

    const rev = await db.evaluationRevision.findFirstOrThrow({
      where: { evaluationId: id, trigger: 'RETURN' },
    });
    expect(rev.revisionNo).toBe(2);
    const first = await db.evaluationRevision.findFirstOrThrow({
      where: { evaluationId: id, revisionNo: 1 },
    });
    expect(before.finalScore).not.toBeNull();
    expect((rev.snapshot as { scores: unknown }).scores).toEqual(
      (first.snapshot as { scores: unknown }).scores,
    );
    const review = await db.evaluationReview.findFirstOrThrow({ where: { evaluationId: id } });
    expect(review).toMatchObject({ action: 'RETURN', reason: 'คะแนนสูงเกินจริง' });
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: 'EVALUATION_RETURN', recordId: id },
    });
    expect(audit.reason).toBe('คะแนนสูงเกินจริง');
  });

  it('resubmission after return keeps every round (Review Focus 3)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await underReview(w);
    await returnEvaluation(db, w.approverCtx, id, { version: await versionOf(id), reason: 'แก้' });
    await fill(w, id, 3);
    const e = await db.evaluation.findUniqueOrThrow({ where: { id } });
    expect(e.status).toBe('SUBMITTED');
    expect(e.submitCount).toBe(2);
    const revs = await db.evaluationRevision.findMany({
      where: { evaluationId: id },
      orderBy: { revisionNo: 'asc' },
    });
    expect(revs.map((r) => [r.revisionNo, r.trigger])).toEqual([
      [1, 'SUBMIT'],
      [2, 'RETURN'],
      [3, 'SUBMIT'],
    ]);
    const final = (n: number) => (revs[n]!.snapshot as { scores: { final: string } }).scores.final;
    expect(final(0)).toBe('100.00');
    expect(final(2)).not.toBe(final(0));
  });
});

describe('reopenEvaluation', () => {
  it('needs evaluation.reopen', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await approved(w);
    await expect(
      reopenEvaluation(db, w.approverCtx, id, { version: await versionOf(id), reason: 'x' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('HR reopens an approved result with a reason', async () => {
    expect(hr.permissions.has('evaluation.reopen')).toBe(true);
    const w = await makeOpenWorld(db, hr);
    const id = await approved(w);
    await expect(
      reopenEvaluation(db, hr, id, { version: await versionOf(id), reason: '' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await reopenEvaluation(db, hr, id, { version: await versionOf(id), reason: 'แก้ชื่อหัวข้อ' });
    const e = await db.evaluation.findUniqueOrThrow({ where: { id } });
    expect(e).toMatchObject({ status: 'RETURNED', approvedById: null, approvedAt: null });
    expect(e.finalScore).toBeNull();
    expect(
      await db.evaluationRevision.count({ where: { evaluationId: id, trigger: 'REOPEN' } }),
    ).toBe(1);
    expect(await db.evaluationReview.count({ where: { evaluationId: id, action: 'REOPEN' } })).toBe(
      1,
    );
    expect(await db.auditLog.count({ where: { action: 'EVALUATION_REOPEN', recordId: id } })).toBe(
      1,
    );
  });

  it('refuses non-approved documents and closed periods', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await underReview(w);
    await expect(
      reopenEvaluation(db, hr, id, { version: await versionOf(id), reason: 'x' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await approveEvaluation(db, w.approverCtx, id, { version: await versionOf(id) });
    await closePeriod(db, hr, w.periodId, { version: (await getPeriod(db, w.periodId)).version });
    await expect(
      reopenEvaluation(db, hr, id, { version: await versionOf(id), reason: 'x' }),
    ).rejects.toMatchObject({ code: 'CONFLICT', message: 'รอบการประเมินปิดแล้ว' });
  });

  it('a draft saved with the pre-reopen version is rejected after reopen', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await approved(w);
    const version = await versionOf(id);
    await reopenEvaluation(db, hr, id, { version, reason: 'x' });
    await expect(
      saveDraft(db, w.supervisorCtx, id, { version, answers: [], summary: SUMMARY }),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  });
});

describe('changing the approver during review (final review I1)', () => {
  it('HR hands an UNDER_REVIEW document to another approver; it goes back to SUBMITTED for them', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await underReview(w);
    const e = await db.evaluation.findUniqueOrThrow({ where: { id } });
    const a = await db.evaluationAssignment.findUniqueOrThrow({ where: { id: e.assignmentId } });
    const next = await w.user('ผู้อนุมัติใหม่', 'APPROVER');
    await expect(
      updateAssignment(db, hr, a.id, { version: a.version, approverUserId: next.id }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { reason: expect.any(Array) } });
    await updateAssignment(db, hr, a.id, {
      version: a.version,
      approverUserId: next.id,
      reason: 'ผู้อนุมัติเดิมลาออก',
    });
    const after = await db.evaluation.findUniqueOrThrow({ where: { id } });
    expect(after.status).toBe('SUBMITTED');
    expect(after.version).toBeGreaterThan(e.version);
    const h = await db.evaluationStatusHistory.findFirstOrThrow({
      where: { evaluationId: id, fromStatus: 'UNDER_REVIEW', toStatus: 'SUBMITTED' },
    });
    expect(h.reason).toBe('ผู้อนุมัติเดิมลาออก');

    // the old approver is locked out, the new one can review
    await expect(
      approveEvaluation(db, w.approverCtx, id, { version: after.version }),
    ).rejects.toMatchObject({ code: expect.stringMatching(/NOT_FOUND|FORBIDDEN/) });
    const nextCtx = ctxFor(['evaluation.view', 'evaluation.approve'], {
      userId: next.id,
      dataScope: 'ASSIGNED',
    });
    const b = await beginReview(db, nextCtx, id);
    expect(b.status).toBe('UNDER_REVIEW');
    await approveEvaluation(db, nextCtx, id, { version: b.version });
    expect((await db.evaluation.findUniqueOrThrow({ where: { id } })).approvedById).toBe(next.id);
  });

  it('the evaluator cannot be changed after approve (M7 lock)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await approved(w);
    const e = await db.evaluation.findUniqueOrThrow({ where: { id } });
    const a = await db.evaluationAssignment.findUniqueOrThrow({ where: { id: e.assignmentId } });
    const other = await w.user('หัวหน้าอื่น', 'SUPERVISOR');
    await expect(
      updateAssignment(db, hr, a.id, {
        version: a.version,
        evaluatorUserId: other.id,
        reason: 'x',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});
