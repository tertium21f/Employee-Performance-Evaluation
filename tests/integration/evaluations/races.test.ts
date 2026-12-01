import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelAssignment, updateAssignment } from '@/modules/assignments/service';
import { saveDraft } from '@/modules/evaluations/draft';
import { submitEvaluation } from '@/modules/evaluations/submit';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, makePublishedTemplate, testDb } from '../helpers';
import { makeOpenWorld } from './world';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

/** Holds the period lock so both writers queue behind it, then releases. */
async function race<A, B>(periodId: string, a: () => Promise<A>, b: () => Promise<B>) {
  const hold = db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`period:${periodId}`}))`;
    await new Promise((r) => setTimeout(r, 300));
  });
  await new Promise((r) => setTimeout(r, 50));
  const result = await Promise.allSettled([a(), b()]);
  await hold;
  return result;
}

async function questionsOf(id: string) {
  const e = await db.evaluation.findUniqueOrThrow({ where: { id }, include: { assignment: true } });
  return db.templateQuestion.findMany({
    where: { section: { templateVersionId: e.assignment.templateVersionId } },
    include: { options: { orderBy: { sortOrder: 'asc' } } },
  });
}

describe('races with assignment changes (final review I1)', () => {
  it('cancel vs submit never leaves a submitted evaluation cancelled', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    const qs = await questionsOf(id);
    await saveDraft(db, w.supervisorCtx, id, {
      version: 1,
      answers: qs.map((q) => ({ templateQuestionId: q.id, optionId: q.options[4]!.id })),
      summary: { strengths: 'a', improvements: 'b', developmentPlan: 'c' },
    });
    const a = await db.evaluationAssignment.findFirstOrThrow({ where: { evaluation: { id } } });
    await race(
      w.periodId,
      () => submitEvaluation(db, w.supervisorCtx, id, { version: 2 }),
      () => cancelAssignment(db, hr, a.id, { version: a.version, reason: 'ลาออก' }),
    );
    const after = await db.evaluation.findUniqueOrThrow({
      where: { id },
      include: { revisions: true },
    });
    const assignment = await db.evaluationAssignment.findUniqueOrThrow({ where: { id: a.id } });
    if (after.revisions.length > 0) {
      expect(after.status).toBe('SUBMITTED');
      expect(assignment.isCancelled).toBe(false);
    } else {
      expect(after.status).toBe('CANCELLED');
      expect(assignment.isCancelled).toBe(true);
    }
  });

  it('template change vs first save never leaves answers to another template', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    const qs = await questionsOf(id);
    const other = await makePublishedTemplate(db);
    const a = await db.evaluationAssignment.findFirstOrThrow({ where: { evaluation: { id } } });
    await race(
      w.periodId,
      () =>
        saveDraft(db, w.supervisorCtx, id, {
          version: 1,
          answers: [{ templateQuestionId: qs[0]!.id, optionId: qs[0]!.options[0]!.id }],
        }),
      () =>
        updateAssignment(db, hr, a.id, { version: a.version, templateVersionId: other.version.id }),
    );
    const assignment = await db.evaluationAssignment.findUniqueOrThrow({ where: { id: a.id } });
    const answers = await db.evaluationAnswer.findMany({
      where: { evaluationId: id },
      include: { templateQuestion: { include: { section: true } } },
    });
    for (const ans of answers)
      expect(ans.templateQuestion.section.templateVersionId).toBe(assignment.templateVersionId);
  });

  it('cancelling or changing an assignment bumps the evaluation version so stale tabs get a conflict', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    const a = await db.evaluationAssignment.findFirstOrThrow({ where: { evaluation: { id } } });
    const other = await w.user('หัวหน้าใหม่', 'SUPERVISOR');
    await updateAssignment(db, hr, a.id, {
      version: a.version,
      evaluatorUserId: other.id,
      reason: 'ย้าย',
    });
    expect((await db.evaluation.findUniqueOrThrow({ where: { id } })).version).toBe(2);
  });
});
