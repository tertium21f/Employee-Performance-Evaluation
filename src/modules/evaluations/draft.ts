import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { AppError, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import type { AuthContext } from '@/modules/rbac/policy';
import {
  EDITABLE_STATUSES,
  loadEvaluation,
  lockEvaluationPeriod,
  readOnlyReason,
  type LoadedEvaluation,
} from './read';
import { TRANSITIONS, type EvaluationStatus } from './workflow';

type Tx = Prisma.TransactionClient;

const text = (max: number) =>
  z
    .string()
    .max(max, `ยาวได้ไม่เกิน ${max} ตัวอักษร`)
    .nullish()
    .transform((v) => (v?.trim() ? v : null));

export const answerInput = z.object({
  templateQuestionId: z.uuid(),
  optionId: z.uuid().nullish(),
  numericValue: z
    .string()
    .trim()
    .nullish()
    .transform((v) => v || null)
    .pipe(
      z
        .string()
        .regex(/^-?\d{1,10}(\.\d{1,4})?$/, 'ตัวเลขไม่ถูกต้อง')
        .nullable(),
    ),
  booleanValue: z.boolean().nullish(),
  textValue: text(4000),
  isNa: z.boolean().optional(),
  naReason: text(500),
  comment: text(2000),
});
export type AnswerInput = z.output<typeof answerInput>;

export const draftInput = z.object({
  version: z.number().int().min(1),
  answers: z.array(answerInput).max(200),
  summary: z
    .object({
      strengths: text(4000),
      improvements: text(4000),
      developmentPlan: text(4000),
      additionalComments: text(4000),
    })
    .partial()
    .optional(),
});

/** Throws unless `ctx` may edit this evaluation now; a non-evaluator gets NOT_FOUND (no hint it exists). */
export function assertEditable(e: LoadedEvaluation, ctx: AuthContext): void {
  if (e.assignment.evaluatorUserId !== ctx.userId) throw new AppError('NOT_FOUND');
  const reason = readOnlyReason(e, ctx);
  if (reason) throw new AppError('CONFLICT', reason);
}

const invalid = (path: string, message: string): never => {
  throw new AppError('VALIDATION', message, { [path]: [message] });
};

const isEmpty = (a: AnswerInput) =>
  !a.isNa &&
  !a.optionId &&
  a.numericValue === null &&
  (a.booleanValue ?? null) === null &&
  !a.textValue &&
  !a.comment;

async function writeAnswers(tx: Tx, e: LoadedEvaluation, answers: AnswerInput[]) {
  const questions = await tx.templateQuestion.findMany({
    where: { section: { templateVersionId: e.assignment.templateVersionId } },
    select: { id: true, options: { select: { id: true } } },
  });
  const byId = new Map(questions.map((q) => [q.id, new Set(q.options.map((o) => o.id))]));
  const seen = new Set<string>();
  answers.forEach((a, i) => {
    const options = byId.get(a.templateQuestionId);
    if (!options || seen.has(a.templateQuestionId)) {
      invalid(`answers.${i}.templateQuestionId`, 'คำถามนี้ไม่อยู่ในแบบประเมิน หรือส่งซ้ำ');
    }
    if (a.optionId && !options!.has(a.optionId))
      invalid(`answers.${i}.optionId`, 'ตัวเลือกไม่ตรงกับคำถาม');
    seen.add(a.templateQuestionId);
  });
  for (const a of answers) {
    const key = {
      evaluationId_templateQuestionId: {
        evaluationId: e.id,
        templateQuestionId: a.templateQuestionId,
      },
    };
    if (isEmpty(a)) {
      await tx.evaluationAnswer.deleteMany({
        where: { evaluationId: e.id, templateQuestionId: a.templateQuestionId },
      });
      continue;
    }
    // N/A keeps only the reason; scores are never taken from the client
    const data = a.isNa
      ? {
          optionId: null,
          numericValue: null,
          booleanValue: null,
          textValue: null,
          isNa: true,
          naReason: a.naReason,
          comment: null,
        }
      : {
          optionId: a.optionId ?? null,
          numericValue: a.numericValue,
          booleanValue: a.booleanValue ?? null,
          textValue: a.textValue,
          isNa: false,
          naReason: null,
          comment: a.comment,
        };
    await tx.evaluationAnswer.upsert({
      where: key,
      create: { evaluationId: e.id, templateQuestionId: a.templateQuestionId, ...data },
      update: { ...data, normalizedScore: null, effectiveWeight: null, weightedScore: null },
    });
  }
}

export async function saveDraft(db: DbClient, ctx: AuthContext, id: string, raw: unknown) {
  const input = parseInput(draftInput, raw);
  return db.$transaction(async (tx) => {
    await lockEvaluationPeriod(tx, id);
    const e = await loadEvaluation(tx, ctx, id);
    assertEditable(e, ctx);
    const from = e.status;
    const action =
      from === 'PENDING' ? TRANSITIONS.START : from === 'RETURNED' ? TRANSITIONS.RESUME : null;
    const now = new Date();
    const s = input.summary ?? {};
    const updated = await tx.evaluation.updateMany({
      where: { id, version: input.version, status: { in: [...EDITABLE_STATUSES] } },
      data: {
        version: { increment: 1 },
        lastSavedAt: now,
        ...(action ? { status: action.to } : {}),
        ...(from === 'PENDING' ? { startedAt: now } : {}),
        ...('strengths' in s ? { strengths: s.strengths } : {}),
        ...('improvements' in s ? { improvements: s.improvements } : {}),
        ...('developmentPlan' in s ? { developmentPlan: s.developmentPlan } : {}),
        ...('additionalComments' in s ? { additionalComments: s.additionalComments } : {}),
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    await writeAnswers(tx, e, input.answers);
    if (action) {
      await tx.evaluationStatusHistory.create({
        data: { evaluationId: id, fromStatus: from, toStatus: action.to, actorUserId: ctx.userId },
      });
    }
    const status: EvaluationStatus = action ? action.to : from;
    return { version: input.version + 1, status, lastSavedAt: now.toISOString() };
  });
}
