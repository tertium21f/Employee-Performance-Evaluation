import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import type { AuthContext } from '@/modules/rbac/policy';
import { canSeeScores, evaluationScopeWhere } from './scope';
import { EVALUATION_STATUSES, type EvaluationStatus } from './workflow';

/** One evaluation as it was when it happened (Requirements §4.12) — snapshot columns only. */
export interface HistoryItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  periodId: string;
  periodName: string;
  periodYear: number;
  departmentName: string;
  positionName: string;
  evaluatorName: string;
  approverName: string | null;
  templateName: string;
  templateVersionNo: number;
  finalScore: string | null;
  gradeCode: string | null;
  gradeLabel: string | null;
  status: EvaluationStatus;
  submittedAt: string | null;
  approvedAt: string | null;
}

const HIDDEN: EvaluationStatus[] = ['PENDING', 'CANCELLED'];
export const HISTORY_STATUSES = EVALUATION_STATUSES.filter((s) => !HIDDEN.includes(s));

const optionalUuid = z
  .uuid()
  .optional()
  .or(z.literal('').transform(() => undefined));

export const historyQuery = paginationSchema.extend({
  search: optionalText,
  employeeId: optionalUuid,
  periodId: optionalUuid,
  departmentId: optionalUuid,
  status: z
    .enum(HISTORY_STATUSES as [EvaluationStatus, ...EvaluationStatus[]])
    .optional()
    .or(z.literal('').transform(() => undefined)),
  year: z.coerce
    .number()
    .int()
    .min(2000)
    .max(2100)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export async function listHistory(db: DbClient, ctx: AuthContext, raw: unknown) {
  const q = parseInput(historyQuery, raw);
  const where: Prisma.EvaluationWhereInput = {
    AND: [
      evaluationScopeWhere(ctx),
      { status: q.status ?? { notIn: HIDDEN } },
      { assignment: { isCancelled: false } },
      q.employeeId ? { assignment: { employeeId: q.employeeId } } : {},
      q.periodId ? { assignment: { periodId: q.periodId } } : {},
      q.year ? { assignment: { period: { year: q.year } } } : {},
      q.departmentId ? { departmentId: q.departmentId } : {}, // department at evaluation time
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
      orderBy: [
        { assignment: { period: { year: 'desc' } } },
        { assignment: { period: { code: 'desc' } } },
        { employeeCode: 'asc' },
      ],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        assignment: {
          select: {
            employeeId: true,
            evaluatorUserId: true,
            approverUserId: true,
            period: {
              select: { id: true, name: true, year: true, scoreVisibleToEvaluator: true },
            },
          },
        },
      },
    }),
  ]);
  const items = rows.map((r): HistoryItem => {
    const visible = canSeeScores(
      ctx,
      r.assignment.period,
      r.assignment.evaluatorUserId,
      r.assignment.approverUserId,
    );
    return {
      id: r.id,
      employeeId: r.assignment.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      periodId: r.assignment.period.id,
      periodName: r.assignment.period.name,
      periodYear: r.assignment.period.year,
      departmentName: r.departmentName,
      positionName: r.positionName,
      evaluatorName: r.evaluatorName,
      approverName: r.approverName,
      templateName: r.templateName,
      templateVersionNo: r.templateVersionNo,
      finalScore: visible ? (r.finalScore?.toString() ?? null) : null,
      gradeCode: visible ? r.gradeCode : null,
      gradeLabel: visible ? r.gradeLabel : null,
      status: r.status,
      submittedAt: r.submittedAt?.toISOString() ?? null,
      approvedAt: r.approvedAt?.toISOString() ?? null,
    };
  });
  return { items, total };
}
