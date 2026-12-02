import type { DbClient } from '@/lib/prisma-client';
import { autoAssign } from '@/modules/assignments/service';
import { openPeriod } from '@/modules/periods/lifecycle';
import { getPeriod } from '@/modules/periods/periods';
import { addParticipants } from '@/modules/periods/setup';
import type { AuthContext } from '@/modules/rbac/policy';
import { ctxFor } from '../helpers';
import { makeWorld } from '../assignments/world';

/** An OPEN period whose staff are assigned to `w.supervisor`; returns contexts and evaluation ids. */
export async function makeOpenWorld(
  db: DbClient,
  hr: AuthContext,
  o: { subordinates?: number; open?: boolean } = {},
) {
  const w = await makeWorld(db, hr, { subordinates: o.subordinates ?? 2 });
  await addParticipants(db, hr, w.periodId, { employeeIds: w.staff.map((e) => e.id) });
  await autoAssign(db, hr, w.periodId, {});
  if (o.open !== false)
    await openPeriod(db, hr, w.periodId, { version: (await getPeriod(db, w.periodId)).version });
  const evaluations = await db.evaluation.findMany({
    where: { assignment: { periodId: w.periodId } },
    include: { assignment: true },
    orderBy: { employeeCode: 'asc' },
  });
  const byEmployee = new Map(evaluations.map((e) => [e.assignment.employeeId, e.id]));
  const supervisorCtx = ctxFor(
    ['dashboard.view', 'evaluation.view', 'evaluation.edit', 'evaluation.submit'],
    {
      userId: w.supervisor.id,
      username: w.supervisor.username,
      employeeId: w.supEmployee.id,
      dataScope: 'ASSIGNED',
    },
  );
  const approverCtx = ctxFor(['dashboard.view', 'evaluation.view', 'evaluation.approve'], {
    userId: w.approver.id,
    username: w.approver.username,
    dataScope: 'ASSIGNED',
  });
  return {
    ...w,
    evaluationOf: (employeeId: string) => byEmployee.get(employeeId)!,
    supervisorCtx,
    approverCtx,
  };
}

/** Saves every question of `id` at `level` (1–5) with a full summary, then submits it. */
export async function fillAndSubmit(
  db: DbClient,
  w: Awaited<ReturnType<typeof makeOpenWorld>>,
  id: string,
  level = 5,
) {
  const { saveDraft } = await import('@/modules/evaluations/draft');
  const { submitEvaluation } = await import('@/modules/evaluations/submit');
  const e = await db.evaluation.findUniqueOrThrow({ where: { id }, include: { assignment: true } });
  const qs = await db.templateQuestion.findMany({
    where: { section: { templateVersionId: e.assignment.templateVersionId } },
    orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
    include: { options: { orderBy: { sortOrder: 'asc' } } },
  });
  await saveDraft(db, w.supervisorCtx, id, {
    version: e.version,
    answers: qs.map((q) => ({ templateQuestionId: q.id, optionId: q.options[level - 1]!.id })),
    summary: { strengths: 'ตรงต่อเวลา', improvements: 'การสื่อสาร', developmentPlan: 'อบรม WMS' },
  });
  await submitEvaluation(db, w.supervisorCtx, id, { version: e.version + 1 });
  return qs;
}
