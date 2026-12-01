import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { saveDraft } from '@/modules/evaluations/draft';
import { getEvaluationForm } from '@/modules/evaluations/read';
import { approveEvaluation, beginReview, returnEvaluation } from '@/modules/evaluations/review';
import { getReviewDetail, getRevision, listReviewQueue } from '@/modules/evaluations/review-read';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, testDb } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from './world';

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

const versionOf = async (id: string) =>
  (await db.evaluation.findUniqueOrThrow({ where: { id } })).version;

/** submit (level 5) → begin → return → resubmit (level 3); returns the id. */
async function roundTrip(w: World) {
  const id = w.evaluationOf(w.staff[0]!.id);
  await fillAndSubmit(db, w, id, 5);
  await beginReview(db, w.approverCtx, id);
  await returnEvaluation(db, w.approverCtx, id, {
    version: await versionOf(id),
    reason: 'คะแนนสูงเกินจริง',
  });
  await fillAndSubmit(db, w, id, 3);
  return id;
}

describe('listReviewQueue', () => {
  it("shows the approver's submitted work by default and filters by status", async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    const [a, b] = w.staff.map((s) => w.evaluationOf(s.id));
    await fillAndSubmit(db, w, a!);
    const todo = await listReviewQueue(db, w.approverCtx, {});
    const ids = todo.items.map((i) => i.id);
    expect(ids).toContain(a);
    expect(ids).not.toContain(b); // PENDING
    const item = todo.items.find((i) => i.id === a)!;
    expect(item).toMatchObject({ status: 'SUBMITTED', periodId: w.periodId });
    expect(item.finalScore).not.toBeNull();
    expect(item.submittedAt).not.toBeNull();

    await beginReview(db, w.approverCtx, a!);
    await approveEvaluation(db, w.approverCtx, a!, { version: await versionOf(a!) });
    expect((await listReviewQueue(db, w.approverCtx, {})).items.map((i) => i.id)).not.toContain(a);
    expect(
      (await listReviewQueue(db, w.approverCtx, { status: 'APPROVED' })).items.map((i) => i.id),
    ).toContain(a);
  });

  it('never lists work assigned to another approver', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const other = await makeActor(db, ['evaluation.view', 'evaluation.approve']);
    const r = await listReviewQueue(db, other, { status: 'ALL' });
    expect(r.items.map((i) => i.id)).not.toContain(id);
  });
});

describe('getReviewDetail', () => {
  it('gives the approver review rights, HR reopen rights only when approved', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const forApprover = await getReviewDetail(db, w.approverCtx, id);
    expect(forApprover.canReview).toBe(true);
    expect(forApprover.form.editable).toBe(false);
    const forHr = await getReviewDetail(db, hr, id);
    expect(forHr).toMatchObject({ canReview: false, canReopen: false });

    await beginReview(db, w.approverCtx, id);
    await approveEvaluation(db, w.approverCtx, id, { version: await versionOf(id) });
    expect((await getReviewDetail(db, hr, id)).canReopen).toBe(true);
    expect((await getReviewDetail(db, w.approverCtx, id)).canReview).toBe(false);
  });

  it('timeline in order with actor and reason; all revisions listed', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await roundTrip(w);
    const d = await getReviewDetail(db, w.approverCtx, id);
    expect(d.timeline.map((t) => [t.kind, t.from, t.to])).toEqual([
      ['STATUS', null, 'PENDING'],
      ['STATUS', 'PENDING', 'IN_PROGRESS'],
      ['STATUS', 'IN_PROGRESS', 'SUBMITTED'],
      ['STATUS', 'SUBMITTED', 'UNDER_REVIEW'],
      ['RETURN', 'UNDER_REVIEW', 'RETURNED'],
      ['STATUS', 'RETURNED', 'IN_PROGRESS'],
      ['STATUS', 'IN_PROGRESS', 'SUBMITTED'],
    ]);
    const ret = d.timeline[4]!;
    expect(ret.reason).toBe('คะแนนสูงเกินจริง');
    expect(ret.actorName).toBeTruthy();
    expect(d.revisions.map((r) => [r.revisionNo, r.trigger])).toEqual([
      [1, 'SUBMIT'],
      [2, 'RETURN'],
      [3, 'SUBMIT'],
    ]);
  });
});

describe('getRevision', () => {
  it('returns each round as it was (Review Focus 3)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = await roundTrip(w);
    const r1 = await getRevision(db, w.approverCtx, id, 1);
    const r3 = await getRevision(db, w.approverCtx, id, 3);
    expect(r1.trigger).toBe('SUBMIT');
    expect(r1.scores!.final).toBe('100.00');
    expect(r3.scores!.final).not.toBe(r1.scores!.final);
    const q = Object.keys(r1.answers)[0]!;
    expect(r1.answers[q]!.optionId).not.toBe(r3.answers[q]!.optionId);
    expect(r1.summary.strengths).toBe('ตรงต่อเวลา');
    await expect(getRevision(db, w.approverCtx, id, 9)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('hides scores from the evaluator when the period hides them (Review Focus 5)', async () => {
    const w = await makeOpenWorld(db, hr);
    await db.evaluationPeriod.update({
      where: { id: w.periodId },
      data: { scoreVisibleToEvaluator: false },
    });
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    expect((await getRevision(db, w.supervisorCtx, id, 1)).scores).toBeNull();
    expect((await getRevision(db, w.approverCtx, id, 1)).scores).not.toBeNull();
  });

  it('is out of reach for users outside the scope', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const other = await makeActor(db, ['evaluation.view']);
    await expect(getRevision(db, { ...other, dataScope: 'ASSIGNED' }, id, 1)).rejects.toMatchObject(
      { code: 'NOT_FOUND' },
    );
  });
});

describe('returnReason on the evaluation form', () => {
  it('shows the latest reason while the evaluator fixes the document', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    expect((await getEvaluationForm(db, w.supervisorCtx, id)).returnReason).toBeNull();
    await beginReview(db, w.approverCtx, id);
    await returnEvaluation(db, w.approverCtx, id, {
      version: await versionOf(id),
      reason: 'แก้ FEFO',
    });
    expect((await getEvaluationForm(db, w.supervisorCtx, id)).returnReason).toBe('แก้ FEFO');
    await saveDraft(db, w.supervisorCtx, id, { version: await versionOf(id), answers: [] });
    expect((await getEvaluationForm(db, w.supervisorCtx, id)).returnReason).toBe('แก้ FEFO');
  });
});
