import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePeriod } from '@/modules/periods/lifecycle';
import { getPeriod } from '@/modules/periods/periods';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { getReviewDetail, getRevision, listReviewQueue } from '@/modules/evaluations/review-read';
import { ctxFor, ensureRoles, makeActor, testDb } from '../helpers';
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

describe('review hardening', () => {
  it('"to review" holds only open periods; closed ones stay under "all"', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    await closePeriod(db, hr, w.periodId, { version: (await getPeriod(db, w.periodId)).version });
    expect((await listReviewQueue(db, w.approverCtx, {})).items.map((i) => i.id)).not.toContain(id);
    expect(
      (await listReviewQueue(db, w.approverCtx, { status: 'ALL' })).items.map((i) => i.id),
    ).toContain(id);
  });

  it('an approver who is also the evaluator still sees the scores they approve (D-54)', async () => {
    const w = await makeOpenWorld(db, hr);
    await db.evaluationPeriod.update({
      where: { id: w.periodId },
      data: { scoreVisibleToEvaluator: false },
    });
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    await db.evaluationAssignment.updateMany({
      where: { evaluation: { id } },
      data: { approverUserId: w.supervisor.id }, // self-approval (workflow.allowSelfApproval)
    });
    const both = ctxFor(
      ['evaluation.view', 'evaluation.edit', 'evaluation.submit', 'evaluation.approve'],
      {
        userId: w.supervisor.id,
        dataScope: 'ASSIGNED',
      },
    );
    expect((await getReviewDetail(db, both, id)).form.scores).not.toBeNull();
    expect((await getRevision(db, both, id, 1)).scores).not.toBeNull();
    // on their other document someone else approves: as a plain evaluator they still see no scores
    const other = w.evaluationOf(w.staff[1]!.id);
    await fillAndSubmit(db, w, other);
    expect((await getRevision(db, both, other, 1)).scores).toBeNull();
  });
});
