import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { bangkokDateOf, fromDateOnly } from '@/lib/dates';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { readUpload } from '@/lib/uploads';
import type { AnswerDraft } from '@/modules/questions/preview';
import { lockPeriod } from '@/modules/periods/periods';
import { can, type AuthContext } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';
import { getVersion, type VersionDetail } from '@/modules/templates/versions';
import { EVALUATION_STATUSES, type EvaluationStatus } from './workflow';
import { canSeeScores, evaluationScopeWhere, seesDraftPeriods } from './scope';

type Tx = Prisma.TransactionClient;

export const EDITABLE_STATUSES: readonly EvaluationStatus[] = [
  'PENDING',
  'IN_PROGRESS',
  'RETURNED',
];

export interface MyEvaluationItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  positionName: string;
  hasPhoto: boolean;
  periodId: string;
  periodName: string;
  status: EvaluationStatus;
  answered: number;
  total: number;
  lastSavedAt: string | null;
  dueDate: string;
  overdue: boolean;
  action: 'START' | 'CONTINUE' | 'VIEW';
}

export const listMyEvaluationsQuery = paginationSchema.extend({
  search: optionalText,
  status: z
    .enum(EVALUATION_STATUSES)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  periodId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

/** An answer counts once the evaluator chose something or marked it N/A. */
export function isAnswered(a: {
  optionId: string | null;
  numericValue: unknown;
  booleanValue: boolean | null;
  textValue: string | null;
  isNa: boolean;
}): boolean {
  return (
    a.isNa ||
    !!a.optionId ||
    a.numericValue !== null ||
    a.booleanValue !== null ||
    !!a.textValue?.trim()
  );
}

/** Only an open period can be worked on; otherwise every document is view-only. */
const actionFor = (s: EvaluationStatus, periodOpen: boolean): MyEvaluationItem['action'] =>
  !periodOpen
    ? 'VIEW'
    : s === 'PENDING'
      ? 'START'
      : s === 'IN_PROGRESS' || s === 'RETURNED'
        ? 'CONTINUE'
        : 'VIEW';
const isOverdue = (due: Date, s: EvaluationStatus, periodOpen = true) =>
  periodOpen && EDITABLE_STATUSES.includes(s) && fromDateOnly(due) < bangkokDateOf(new Date());

export async function listMyEvaluations(db: DbClient, ctx: AuthContext, raw: unknown) {
  const q = parseInput(listMyEvaluationsQuery, raw);
  const where: Prisma.EvaluationWhereInput = {
    AND: [
      {
        assignment: {
          evaluatorUserId: ctx.userId,
          isCancelled: false,
          period: { status: { not: 'DRAFT' } },
        },
      },
      q.status ? { status: q.status } : {},
      q.periodId ? { assignment: { periodId: q.periodId } } : {},
      q.search
        ? {
            OR: [
              { employeeCode: { contains: q.search, mode: 'insensitive' } },
              { employeeName: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {},
    ],
  };
  const rows = await db.evaluation.findMany({
    where,
    include: {
      assignment: {
        select: {
          employeeId: true,
          dueDate: true,
          templateVersionId: true,
          period: { select: { id: true, name: true, status: true } },
          employee: { select: { profileImagePath: true } },
        },
      },
      answers: {
        select: {
          optionId: true,
          numericValue: true,
          booleanValue: true,
          textValue: true,
          isNa: true,
        },
      },
    },
  });
  const totals = new Map<string, number>();
  for (const id of new Set(rows.map((r) => r.assignment.templateVersionId))) {
    totals.set(
      id,
      await db.templateQuestion.count({ where: { section: { templateVersionId: id } } }),
    );
  }
  const items = rows
    .map((r): MyEvaluationItem => ({
      id: r.id,
      employeeId: r.assignment.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      departmentName: r.departmentName,
      positionName: r.positionName,
      hasPhoto: !!r.assignment.employee.profileImagePath,
      periodId: r.assignment.period.id,
      periodName: r.assignment.period.name,
      status: r.status,
      answered: r.answers.filter(isAnswered).length,
      total: totals.get(r.assignment.templateVersionId) ?? 0,
      lastSavedAt: r.lastSavedAt?.toISOString() ?? null,
      dueDate: fromDateOnly(r.assignment.dueDate),
      overdue: isOverdue(r.assignment.dueDate, r.status, r.assignment.period.status === 'OPEN'),
      action: actionFor(r.status, r.assignment.period.status === 'OPEN'),
    }))
    .sort(
      (a, b) =>
        Number(a.action === 'VIEW') - Number(b.action === 'VIEW') ||
        a.dueDate.localeCompare(b.dueDate) ||
        a.employeeCode.localeCompare(b.employeeCode),
    );
  return {
    items: items.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
    total: items.length,
  };
}

export interface EvaluationSummary {
  strengths: string;
  improvements: string;
  developmentPlan: string;
  additionalComments: string;
}
export interface EvaluationForm {
  id: string;
  version: number;
  status: EvaluationStatus;
  editable: boolean;
  readOnlyReason: string | null;
  scoreVisible: boolean;
  employee: {
    id: string;
    code: string;
    name: string;
    departmentName: string;
    positionName: string;
    hasPhoto: boolean;
  };
  evaluatorName: string;
  approverName: string | null;
  period: {
    id: string;
    name: string;
    status: 'DRAFT' | 'OPEN' | 'CLOSED' | 'ARCHIVED';
    dueDate: string;
    overdue: boolean;
  };
  template: VersionDetail;
  answers: Record<string, AnswerDraft>;
  summary: EvaluationSummary;
  requiredSummary: { strengths: boolean; improvements: boolean; developmentPlan: boolean };
  lastSavedAt: string | null;
  submittedAt: string | null;
  /** Why the document was last sent back, while the evaluator is still fixing it (M9). */
  returnReason: string | null;
  scores: {
    final: string | null;
    gradeCode: string | null;
    gradeLabel: string | null;
    sections: { sectionId: string; rawScore: string | null }[];
  } | null;
}

const READ_ONLY: Partial<Record<EvaluationStatus, string>> = {
  SUBMITTED: 'ส่งแบบประเมินแล้ว',
  UNDER_REVIEW: 'ส่งแบบประเมินแล้ว — อยู่ระหว่างการตรวจ',
  APPROVED: 'แบบประเมินได้รับการอนุมัติแล้ว',
  CANCELLED: 'แบบประเมินนี้ถูกยกเลิก',
};

/**
 * Takes M7's period lock for the evaluation's period, so drafts and submits serialise with close,
 * cancel and assignment changes (final review I1). Unknown ids pass through; loadEvaluation 404s them.
 */
export async function lockEvaluationPeriod(tx: Tx, id: string): Promise<void> {
  assertUuid(id);
  const e = await tx.evaluation.findUnique({
    where: { id },
    select: { assignment: { select: { periodId: true } } },
  });
  if (e) await lockPeriod(tx, e.assignment.periodId);
}

/** Loads an evaluation the viewer may see (else NOT_FOUND) with everything the form needs. */
export async function loadEvaluation(db: DbClient | Tx, ctx: AuthContext, id: string) {
  assertUuid(id);
  const e = await db.evaluation.findFirst({
    where: { AND: [{ id }, evaluationScopeWhere(ctx)] },
    include: {
      assignment: {
        include: {
          period: {
            select: {
              id: true,
              name: true,
              status: true,
              scoreVisibleToEvaluator: true,
              gradingScaleVersionId: true,
            },
          },
          employee: { select: { profileImagePath: true } },
        },
      },
      answers: true,
      sectionScores: true,
    },
  });
  if (!e) throw new AppError('NOT_FOUND');
  if (e.assignment.period.status === 'DRAFT' && !seesDraftPeriods(ctx))
    throw new AppError('NOT_FOUND');
  return e;
}
export type LoadedEvaluation = Awaited<ReturnType<typeof loadEvaluation>>;

/** Why the viewer cannot edit, or null when they can. */
export function readOnlyReason(e: LoadedEvaluation, ctx: AuthContext): string | null {
  if (e.assignment.evaluatorUserId !== ctx.userId) return 'คุณดูแบบประเมินนี้ได้อย่างเดียว';
  if (e.assignment.isCancelled) return 'การมอบหมายนี้ถูกยกเลิกแล้ว';
  if (e.assignment.period.status !== 'OPEN') return 'รอบการประเมินปิดแล้ว';
  if (!EDITABLE_STATUSES.includes(e.status)) return READ_ONLY[e.status] ?? 'แก้ไขไม่ได้';
  if (!can(ctx, 'evaluation.edit')) return 'คุณไม่มีสิทธิ์แก้ไขแบบประเมิน';
  return null;
}

export function toAnswerDraft(a: LoadedEvaluation['answers'][number]): AnswerDraft {
  return {
    ...(a.optionId ? { optionId: a.optionId } : {}),
    ...(a.numericValue !== null ? { numericValue: a.numericValue.toString() } : {}),
    ...(a.booleanValue !== null ? { booleanValue: a.booleanValue } : {}),
    ...(a.textValue !== null ? { textValue: a.textValue } : {}),
    ...(a.isNa ? { isNa: true } : {}),
    ...(a.naReason !== null ? { naReason: a.naReason } : {}),
    ...(a.comment !== null ? { comment: a.comment } : {}),
  };
}

/** The reason of the latest Return/Reopen while the document waits for resubmission. */
async function returnReasonOf(db: DbClient, e: LoadedEvaluation): Promise<string | null> {
  if (e.status !== 'RETURNED' && e.status !== 'IN_PROGRESS') return null;
  const last = await db.evaluationReview.findFirst({
    where: { evaluationId: e.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return last && last.action !== 'APPROVE' ? last.reason : null;
}

export async function getEvaluationForm(
  db: DbClient,
  ctx: AuthContext,
  id: string,
): Promise<EvaluationForm> {
  const e = await loadEvaluation(db, ctx, id);
  const reason = readOnlyReason(e, ctx);
  const scoreVisible = canSeeScores(
    ctx,
    e.assignment.period,
    e.assignment.evaluatorUserId,
    e.assignment.approverUserId,
  );
  return {
    id: e.id,
    returnReason: await returnReasonOf(db, e),
    version: e.version,
    status: e.status,
    editable: reason === null,
    readOnlyReason: reason,
    scoreVisible,
    employee: {
      id: e.assignment.employeeId,
      code: e.employeeCode,
      name: e.employeeName,
      departmentName: e.departmentName,
      positionName: e.positionName,
      hasPhoto: !!e.assignment.employee.profileImagePath,
    },
    evaluatorName: e.evaluatorName,
    approverName: e.approverName,
    period: {
      id: e.assignment.period.id,
      name: e.assignment.period.name,
      status: e.assignment.period.status,
      dueDate: fromDateOnly(e.assignment.dueDate),
      overdue: isOverdue(e.assignment.dueDate, e.status, e.assignment.period.status === 'OPEN'),
    },
    template: await getVersion(db, e.assignment.templateVersionId),
    answers: Object.fromEntries(e.answers.map((a) => [a.templateQuestionId, toAnswerDraft(a)])),
    summary: {
      strengths: e.strengths ?? '',
      improvements: e.improvements ?? '',
      developmentPlan: e.developmentPlan ?? '',
      additionalComments: e.additionalComments ?? '',
    },
    requiredSummary: await getSetting(db, 'evaluation.requireSummaryFields'),
    lastSavedAt: e.lastSavedAt?.toISOString() ?? null,
    submittedAt: e.submittedAt?.toISOString() ?? null,
    scores:
      scoreVisible && e.finalScore !== null
        ? {
            final: e.finalScore.toString(),
            gradeCode: e.gradeCode,
            gradeLabel: e.gradeLabel,
            sections: e.sectionScores.map((s) => ({
              sectionId: s.templateSectionId,
              rawScore: s.rawScore?.toString() ?? null,
            })),
          }
        : null,
  };
}

export async function readEvaluationPhoto(
  db: DbClient,
  ctx: AuthContext,
  id: string,
): Promise<Uint8Array> {
  const e = await loadEvaluation(db, ctx, id);
  const bytes = e.assignment.employee.profileImagePath
    ? await readUpload(e.assignment.employee.profileImagePath)
    : null;
  if (!bytes) throw new AppError('NOT_FOUND');
  return bytes;
}
