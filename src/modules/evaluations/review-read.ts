import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { bangkokDateOf, fromDateOnly } from '@/lib/dates';
import { AppError, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import type { AnswerDraft } from '@/modules/questions/preview';
import { can, type AuthContext } from '@/modules/rbac/policy';
import {
  getEvaluationForm,
  loadEvaluation,
  type EvaluationForm,
  type EvaluationSummary,
  type LoadedEvaluation,
} from './read';
import { canSeeScores } from './scope';
import { TRANSITIONS, type EvaluationStatus } from './workflow';

export interface ReviewQueueItem {
  id: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  positionName: string;
  hasPhoto: boolean;
  periodId: string;
  periodName: string;
  evaluatorName: string;
  status: EvaluationStatus;
  submittedAt: string | null;
  finalScore: string | null;
  gradeCode: string | null;
  approvalDueDate: string;
  overdue: boolean;
}

export const REVIEW_QUEUE_FILTERS = ['TODO', 'RETURNED', 'APPROVED', 'ALL'] as const;
export type ReviewQueueFilter = (typeof REVIEW_QUEUE_FILTERS)[number];

export const reviewQueueQuery = paginationSchema.extend({
  search: optionalText,
  periodId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  status: z
    .enum(REVIEW_QUEUE_FILTERS)
    .optional()
    .or(z.literal('').transform(() => undefined))
    .transform((v) => v ?? 'TODO'),
});

const TO_REVIEW: EvaluationStatus[] = ['SUBMITTED', 'UNDER_REVIEW'];

const statusWhere = (f: ReviewQueueFilter): Prisma.EvaluationWhereInput => {
  switch (f) {
    case 'TODO': // only work that can still be acted on: closed periods are listed under ALL
      return { status: { in: TO_REVIEW }, assignment: { period: { status: 'OPEN' } } };
    case 'RETURNED': // sent back and not yet resubmitted, including while the evaluator is fixing it
      return {
        OR: [{ status: 'RETURNED' }, { status: 'IN_PROGRESS', submitCount: { gt: 0 } }],
      };
    case 'APPROVED':
      return { status: 'APPROVED' };
    case 'ALL':
      return {};
  }
};

/** Work waiting on the signed-in approver (D-56: only documents they are assigned to). */
export async function listReviewQueue(db: DbClient, ctx: AuthContext, raw: unknown) {
  const q = parseInput(reviewQueueQuery, raw);
  const where: Prisma.EvaluationWhereInput = {
    AND: [
      {
        assignment: {
          approverUserId: ctx.userId,
          isCancelled: false,
          period: { status: { not: 'DRAFT' } },
        },
      },
      statusWhere(q.status),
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
  const [total, rows] = await Promise.all([
    db.evaluation.count({ where }),
    db.evaluation.findMany({
      where,
      orderBy: [{ submittedAt: 'asc' }, { employeeCode: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        assignment: {
          select: {
            evaluatorUserId: true,
            period: {
              select: {
                id: true,
                name: true,
                status: true,
                approvalDueDate: true,
                scoreVisibleToEvaluator: true,
              },
            },
            employee: { select: { profileImagePath: true } },
          },
        },
      },
    }),
  ]);
  const today = bangkokDateOf(new Date());
  const items = rows.map((r): ReviewQueueItem => {
    const p = r.assignment.period;
    const due = fromDateOnly(p.approvalDueDate);
    const visible = canSeeScores(ctx, p, r.assignment.evaluatorUserId, ctx.userId);
    return {
      id: r.id,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      departmentName: r.departmentName,
      positionName: r.positionName,
      hasPhoto: !!r.assignment.employee.profileImagePath,
      periodId: p.id,
      periodName: p.name,
      evaluatorName: r.evaluatorName,
      status: r.status,
      submittedAt: r.submittedAt?.toISOString() ?? null,
      finalScore: visible ? (r.finalScore?.toString() ?? null) : null,
      gradeCode: visible ? r.gradeCode : null,
      approvalDueDate: due,
      overdue: p.status === 'OPEN' && TO_REVIEW.includes(r.status) && due < today,
    };
  });
  return { items, total };
}

export interface TimelineEntry {
  at: string;
  kind: 'STATUS' | 'APPROVE' | 'RETURN' | 'REOPEN';
  from: EvaluationStatus | null;
  to: EvaluationStatus;
  actorName: string;
  reason: string | null;
}
export interface RevisionItem {
  id: string;
  revisionNo: number;
  trigger: 'SUBMIT' | 'RETURN' | 'REOPEN';
  createdAt: string;
  createdByName: string;
}
export interface ReviewDetail {
  form: EvaluationForm;
  canReview: boolean;
  canReopen: boolean;
  timeline: TimelineEntry[];
  revisions: RevisionItem[];
}

const kindOf = (from: EvaluationStatus | null, to: EvaluationStatus): TimelineEntry['kind'] =>
  to === 'APPROVED'
    ? 'APPROVE'
    : to === 'RETURNED'
      ? from === 'APPROVED'
        ? 'REOPEN'
        : 'RETURN'
      : 'STATUS';

const isActive = (e: LoadedEvaluation) =>
  !e.assignment.isCancelled && e.assignment.period.status === 'OPEN';

export function canReviewDoc(ctx: AuthContext, e: LoadedEvaluation): boolean {
  return (
    isActive(e) &&
    e.assignment.approverUserId === ctx.userId &&
    can(ctx, TRANSITIONS.APPROVE.permission) &&
    TO_REVIEW.includes(e.status)
  );
}
export function canReopenDoc(ctx: AuthContext, e: LoadedEvaluation): boolean {
  return isActive(e) && can(ctx, TRANSITIONS.REOPEN.permission) && e.status === 'APPROVED';
}

/**
 * The read-only document plus its history. The timeline is the status history alone: every
 * review action writes exactly one status row carrying the same reason, so nothing is listed twice.
 */
export async function getReviewDetail(
  db: DbClient,
  ctx: AuthContext,
  id: string,
): Promise<ReviewDetail> {
  const e = await loadEvaluation(db, ctx, id);
  const form = await getEvaluationForm(db, ctx, id);
  const [history, revisions] = await Promise.all([
    db.evaluationStatusHistory.findMany({
      where: { evaluationId: id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { actor: { select: { displayName: true } } },
    }),
    db.evaluationRevision.findMany({
      where: { evaluationId: id },
      orderBy: { revisionNo: 'asc' },
      include: { createdBy: { select: { displayName: true } } },
    }),
  ]);
  return {
    form: {
      ...form,
      editable: false,
      readOnlyReason: form.readOnlyReason ?? 'คุณดูแบบประเมินนี้ได้อย่างเดียว',
    },
    canReview: canReviewDoc(ctx, e),
    canReopen: canReopenDoc(ctx, e),
    timeline: history.map((h) => ({
      at: h.createdAt.toISOString(),
      kind: kindOf(h.fromStatus, h.toStatus),
      from: h.fromStatus,
      to: h.toStatus,
      actorName: h.actor.displayName,
      reason: h.reason,
    })),
    revisions: revisions.map((r) => ({
      id: r.id,
      revisionNo: r.revisionNo,
      trigger: r.trigger,
      createdAt: r.createdAt.toISOString(),
      createdByName: r.createdBy.displayName,
    })),
  };
}

export interface RevisionDetail {
  revisionNo: number;
  trigger: 'SUBMIT' | 'RETURN' | 'REOPEN';
  createdAt: string;
  createdByName: string;
  answers: Record<string, AnswerDraft>;
  summary: EvaluationSummary;
  /** null when the viewer may not see scores (D-54) or the round had none. */
  scores: {
    final: string | null;
    grade: { code: string; label: string } | null;
    sections: { sectionId: string; rawScore: string | null }[];
  } | null;
}

interface StoredSnapshot {
  answers?: Record<string, AnswerDraft>;
  summary?: Partial<Record<keyof EvaluationSummary, string | null>>;
  scores?: {
    final?: string | null;
    grade?: { code: string; label: string } | null;
    sections?: { sectionId: string; rawScore: string | null }[];
  } | null;
}

export async function getRevision(
  db: DbClient,
  ctx: AuthContext,
  evaluationId: string,
  revisionNo: number,
): Promise<RevisionDetail> {
  const e = await loadEvaluation(db, ctx, evaluationId);
  if (!Number.isInteger(revisionNo) || revisionNo < 1) throw new AppError('NOT_FOUND');
  const r = await db.evaluationRevision.findUnique({
    where: { evaluationId_revisionNo: { evaluationId, revisionNo } },
    include: { createdBy: { select: { displayName: true } } },
  });
  if (!r) throw new AppError('NOT_FOUND');
  const s = (r.snapshot ?? {}) as StoredSnapshot;
  const visible = canSeeScores(
    ctx,
    e.assignment.period,
    e.assignment.evaluatorUserId,
    e.assignment.approverUserId,
  );
  return {
    revisionNo: r.revisionNo,
    trigger: r.trigger,
    createdAt: r.createdAt.toISOString(),
    createdByName: r.createdBy.displayName,
    answers: s.answers ?? {},
    summary: {
      strengths: s.summary?.strengths ?? '',
      improvements: s.summary?.improvements ?? '',
      developmentPlan: s.summary?.developmentPlan ?? '',
      additionalComments: s.summary?.additionalComments ?? '',
    },
    scores:
      visible && s.scores
        ? {
            final: s.scores.final ?? null,
            grade: s.scores.grade
              ? { code: s.scores.grade.code, label: s.scores.grade.label }
              : null,
            sections: (s.scores.sections ?? []).map((x) => ({
              sectionId: x.sectionId,
              rawScore: x.rawScore ?? null,
            })),
          }
        : null,
  };
}
