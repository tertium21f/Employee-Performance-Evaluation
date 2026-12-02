import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { AppError, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { can, type AuthContext } from '@/modules/rbac/policy';
import { loadEvaluation, lockEvaluationPeriod, toAnswerDraft, type LoadedEvaluation } from './read';
import { TRANSITIONS, type EvaluationStatus, type WorkflowAction } from './workflow';

type Tx = Prisma.TransactionClient;

const versionInput = z.object({ version: z.number().int().min(1) });
const reasonInput = versionInput.extend({
  reason: z.string().trim().min(1, 'กรุณาระบุเหตุผล').max(1000),
});

const NOT_ASSIGNED = 'เฉพาะผู้อนุมัติที่ได้รับมอบหมาย';

/** Common guards for every review action; the caller already holds the period lock. */
async function guarded(
  tx: Tx,
  ctx: AuthContext,
  id: string,
  action: WorkflowAction,
  version: number,
  o: { assignedApproverOnly: boolean },
): Promise<LoadedEvaluation> {
  const e = await loadEvaluation(tx, ctx, id);
  const rule = TRANSITIONS[action];
  if (!can(ctx, rule.permission)) throw new AppError('FORBIDDEN');
  if (o.assignedApproverOnly && e.assignment.approverUserId !== ctx.userId)
    throw new AppError('FORBIDDEN', NOT_ASSIGNED);
  if (e.assignment.isCancelled) throw new AppError('CONFLICT', 'การมอบหมายนี้ถูกยกเลิกแล้ว');
  if (e.assignment.period.status !== 'OPEN') throw new AppError('CONFLICT', 'รอบการประเมินปิดแล้ว');
  if (!(rule.from as readonly string[]).includes(e.status))
    throw new AppError('CONFLICT', 'สถานะของแบบประเมินเปลี่ยนไปแล้ว กรุณาโหลดใหม่');
  if (e.version !== version) throw new AppError('VERSION_CONFLICT');
  return e;
}

/** Claims the row for a transition; a concurrent action that already moved it finds nothing. */
async function claim(
  tx: Tx,
  e: LoadedEvaluation,
  action: WorkflowAction,
  data: Prisma.EvaluationUncheckedUpdateManyInput = {},
) {
  const claimed = await tx.evaluation.updateMany({
    where: { id: e.id, version: e.version, status: e.status },
    data: { ...data, status: TRANSITIONS[action].to, version: { increment: 1 } },
  });
  if (claimed.count === 0) throw new AppError('VERSION_CONFLICT');
}

const history = (
  tx: Tx,
  ctx: AuthContext,
  e: LoadedEvaluation,
  to: EvaluationStatus,
  reason: string | null = null,
) =>
  tx.evaluationStatusHistory.create({
    data: {
      evaluationId: e.id,
      fromStatus: e.status,
      toStatus: to,
      actorUserId: ctx.userId,
      reason,
    },
  });

/** Clears every computed score of an evaluation (D-58); answers and summary stay. */
export async function clearScores(tx: Tx, evaluationId: string): Promise<void> {
  await tx.evaluation.update({
    where: { id: evaluationId },
    data: {
      finalScoreRaw: null,
      finalScore: null,
      gradeCode: null,
      gradeLabel: null,
      gradingScaleVersionId: null,
      scoreBreakdown: Prisma.DbNull,
      calculatedAt: null,
    },
  });
  await tx.evaluationSectionScore.deleteMany({ where: { evaluationId } });
  await tx.evaluationAnswer.updateMany({
    where: { evaluationId },
    data: { normalizedScore: null, effectiveWeight: null, weightedScore: null },
  });
}

/**
 * Keeps the result being sent back as a revision (Requirements §4.11). Scores come from the last
 * SUBMIT revision — the document is locked after submit, so they are the scores of these answers.
 */
async function keepRevision(
  tx: Tx,
  ctx: AuthContext,
  e: LoadedEvaluation,
  trigger: 'RETURN' | 'REOPEN',
) {
  const last = await tx.evaluationRevision.findFirst({
    where: { evaluationId: e.id },
    orderBy: { revisionNo: 'desc' },
  });
  const submitted = await tx.evaluationRevision.findFirst({
    where: { evaluationId: e.id, trigger: 'SUBMIT' },
    orderBy: { revisionNo: 'desc' },
  });
  const scores = (submitted?.snapshot as { scores?: unknown } | undefined)?.scores ?? null;
  await tx.evaluationRevision.create({
    data: {
      evaluationId: e.id,
      revisionNo: (last?.revisionNo ?? 0) + 1,
      trigger,
      createdById: ctx.userId,
      snapshot: {
        answers: Object.fromEntries(e.answers.map((a) => [a.templateQuestionId, toAnswerDraft(a)])),
        summary: {
          strengths: e.strengths,
          improvements: e.improvements,
          developmentPlan: e.developmentPlan,
          additionalComments: e.additionalComments,
        },
        scores,
      } as unknown as Prisma.InputJsonValue,
    },
  });
}

/** U3: the assigned approver opening a SUBMITTED document starts the review. Idempotent. */
export async function beginReview(
  db: DbClient,
  ctx: AuthContext,
  id: string,
): Promise<{ version: number; status: EvaluationStatus }> {
  return db.$transaction(async (tx) => {
    await lockEvaluationPeriod(tx, id);
    const e = await loadEvaluation(tx, ctx, id);
    const current = { version: e.version, status: e.status };
    if (
      e.status !== 'SUBMITTED' ||
      e.assignment.approverUserId !== ctx.userId ||
      !can(ctx, TRANSITIONS.BEGIN_REVIEW.permission) ||
      e.assignment.isCancelled ||
      e.assignment.period.status !== 'OPEN'
    )
      return current;
    await claim(tx, e, 'BEGIN_REVIEW');
    await history(tx, ctx, e, TRANSITIONS.BEGIN_REVIEW.to);
    return { version: e.version + 1, status: TRANSITIONS.BEGIN_REVIEW.to };
  });
}

export async function approveEvaluation(db: DbClient, ctx: AuthContext, id: string, raw: unknown) {
  const input = parseInput(versionInput, raw);
  return db.$transaction(async (tx) => {
    await lockEvaluationPeriod(tx, id);
    const e = await guarded(tx, ctx, id, 'APPROVE', input.version, { assignedApproverOnly: true });
    const now = new Date();
    await claim(tx, e, 'APPROVE', { approvedById: ctx.userId, approvedAt: now });
    await tx.evaluationReview.create({
      data: { evaluationId: id, action: 'APPROVE', actorUserId: ctx.userId },
    });
    await history(tx, ctx, e, TRANSITIONS.APPROVE.to);
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'EVALUATION_APPROVE',
      module: 'evaluation',
      recordId: id,
      newValue: { finalScore: e.finalScore?.toString() ?? null, gradeCode: e.gradeCode },
    });
    return { version: input.version + 1 };
  });
}

async function sendBack(
  db: DbClient,
  ctx: AuthContext,
  id: string,
  raw: unknown,
  action: 'RETURN' | 'REOPEN',
) {
  const input = parseInput(reasonInput, raw);
  return db.$transaction(async (tx) => {
    await lockEvaluationPeriod(tx, id);
    const e = await guarded(tx, ctx, id, action, input.version, {
      assignedApproverOnly: action === 'RETURN',
    });
    await claim(tx, e, action, action === 'REOPEN' ? { approvedById: null, approvedAt: null } : {});
    await keepRevision(tx, ctx, e, action);
    await clearScores(tx, id);
    await tx.evaluationReview.create({
      data: { evaluationId: id, action, reason: input.reason, actorUserId: ctx.userId },
    });
    await history(tx, ctx, e, TRANSITIONS[action].to, input.reason);
    await writeAudit(tx, {
      userId: ctx.userId,
      action: `EVALUATION_${action}`,
      module: 'evaluation',
      recordId: id,
      previousValue: {
        status: e.status,
        finalScore: e.finalScore?.toString() ?? null,
        gradeCode: e.gradeCode,
      },
      newValue: { status: TRANSITIONS[action].to },
      reason: input.reason,
    });
    return { version: input.version + 1 };
  });
}

export const returnEvaluation = (db: DbClient, ctx: AuthContext, id: string, raw: unknown) =>
  sendBack(db, ctx, id, raw, 'RETURN');

export const reopenEvaluation = (db: DbClient, ctx: AuthContext, id: string, raw: unknown) =>
  sendBack(db, ctx, id, raw, 'REOPEN');
