import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { fromDateOnly } from '@/lib/dates';
import type { DbClient } from '@/lib/prisma-client';
import { canSeeScores, evaluationScopeWhere } from '@/modules/evaluations/scope';
import { EVALUATION_STATUSES, type EvaluationStatus } from '@/modules/evaluations/workflow';
import type { AuthContext } from '@/modules/rbac/policy';
import type { ReportFact } from './types';

type SectionRow = {
  templateSectionId: string;
  rawScore: { toString(): string } | null;
  templateSection: { title: string; sortOrder: number; weight: { toString(): string } };
};

export { SCORED_STATUSES, type FactSection, type ReportFact } from './types';

const optionalUuid = z
  .uuid()
  .optional()
  .or(z.literal('').transform(() => undefined));
const REPORT_STATUSES = EVALUATION_STATUSES.filter((s) => s !== 'CANCELLED') as [
  EvaluationStatus,
  ...EvaluationStatus[],
];

export const reportFilterSchema = z.object({
  periodId: optionalUuid,
  year: z.coerce
    .number()
    .int()
    .min(2000)
    .max(2100)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  departmentId: optionalUuid,
  positionId: optionalUuid,
  evaluatorUserId: optionalUuid,
  status: z
    .enum(REPORT_STATUSES)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  approvedOnly: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
    .optional()
    .transform((v) => v ?? false),
});
export type ReportFilters = z.infer<typeof reportFilterSchema>;

/** Every report number starts here: one scoped query (Design §6.2), scores hidden per D-54. */
function factsWhere(ctx: AuthContext, f: Partial<ReportFilters>): Prisma.EvaluationWhereInput {
  return {
    AND: [
      evaluationScopeWhere(ctx),
      { status: f.status ?? { not: 'CANCELLED' } },
      { assignment: { isCancelled: false, period: { status: { not: 'DRAFT' } } } },
      f.periodId ? { assignment: { periodId: f.periodId } } : {},
      f.year ? { assignment: { period: { year: f.year } } } : {},
      f.departmentId ? { departmentId: f.departmentId } : {},
      f.positionId ? { positionId: f.positionId } : {},
      f.evaluatorUserId ? { assignment: { evaluatorUserId: f.evaluatorUserId } } : {},
    ],
  };
}

/**
 * Section scores are only loaded when asked (the Section report): every other view would pull
 * one row per section per document for nothing (M10 final review I3).
 */
export async function loadFacts(
  db: DbClient,
  ctx: AuthContext,
  f: Partial<ReportFilters>,
  o: { sections?: boolean } = {},
): Promise<ReportFact[]> {
  const rows = await db.evaluation.findMany({
    where: factsWhere(ctx, f),
    orderBy: [{ employeeCode: 'asc' }],
    include: {
      assignment: {
        select: {
          employeeId: true,
          evaluatorUserId: true,
          approverUserId: true,
          templateVersionId: true,
          dueDate: true,
          period: {
            select: {
              id: true,
              code: true,
              name: true,
              year: true,
              status: true,
              approvalDueDate: true,
              scoreVisibleToEvaluator: true,
              gradingScaleVersionId: true,
            },
          },
        },
      },
      ...(o.sections
        ? {
            sectionScores: {
              include: {
                templateSection: { select: { title: true, sortOrder: true, weight: true } },
              },
            },
          }
        : {}),
    },
  });
  return rows.map((r): ReportFact => {
    const a = r.assignment;
    const p = a.period;
    const visible = canSeeScores(ctx, p, a.evaluatorUserId, a.approverUserId);
    return {
      id: r.id,
      status: r.status,
      periodId: p.id,
      periodCode: p.code,
      periodName: p.name,
      periodYear: p.year,
      periodStatus: p.status as ReportFact['periodStatus'],
      gradingScaleVersionId: p.gradingScaleVersionId,
      dueDate: fromDateOnly(a.dueDate),
      approvalDueDate: fromDateOnly(p.approvalDueDate),
      employeeId: a.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      departmentId: r.departmentId,
      departmentName: r.departmentName,
      positionId: r.positionId,
      positionName: r.positionName,
      evaluatorUserId: a.evaluatorUserId,
      evaluatorName: r.evaluatorName,
      approverUserId: a.approverUserId,
      approverName: r.approverName,
      templateVersionId: a.templateVersionId,
      templateName: r.templateName,
      templateVersionNo: r.templateVersionNo,
      scoreVisible: visible,
      finalScore: visible ? (r.finalScore?.toString() ?? null) : null,
      gradeCode: visible ? r.gradeCode : null,
      gradeLabel: visible ? r.gradeLabel : null,
      sections:
        visible && 'sectionScores' in r
          ? (r.sectionScores as unknown as SectionRow[])
              .map((s) => ({
                sectionId: s.templateSectionId,
                title: s.templateSection.title,
                sortOrder: s.templateSection.sortOrder,
                weight: s.templateSection.weight.toString(),
                rawScore: s.rawScore?.toString() ?? null,
              }))
              .sort((x, y) => x.sortOrder - y.sortOrder)
          : [],
      submittedAt: r.submittedAt?.toISOString() ?? null,
      approvedAt: r.approvedAt?.toISOString() ?? null,
    };
  });
}

export interface FilterOptions {
  periods: { id: string; name: string; year: number; status: ReportFact['periodStatus'] }[];
  departments: { id: string; name: string }[];
  positions: { id: string; name: string }[];
  evaluators: { id: string; name: string }[];
  years: number[];
}

const distinct = <T extends { id: string }>(items: T[]) => [
  ...new Map(items.map((i) => [i.id, i])).values(),
];
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'th');

/** Filter choices drawn from the viewer's own facts, so they never name anything out of scope. */
export async function loadFilterOptions(db: DbClient, ctx: AuthContext): Promise<FilterOptions> {
  // a light scoped query: options must not cost a full fact load of every past period (final review I3)
  const rows = await db.evaluation.findMany({
    where: factsWhere(ctx, {}),
    select: {
      departmentId: true,
      departmentName: true,
      positionId: true,
      positionName: true,
      evaluatorName: true,
      assignment: {
        select: {
          evaluatorUserId: true,
          period: { select: { id: true, code: true, name: true, year: true, status: true } },
        },
      },
    },
  });
  const periods = distinct(rows.map((r) => r.assignment.period))
    .sort((a, b) => b.year - a.year || b.code.localeCompare(a.code))
    .map((p) => ({
      id: p.id,
      name: p.name,
      year: p.year,
      status: p.status as ReportFact['periodStatus'],
    }));
  return {
    periods,
    departments: distinct(rows.map((r) => ({ id: r.departmentId, name: r.departmentName }))).sort(
      byName,
    ),
    positions: distinct(rows.map((r) => ({ id: r.positionId, name: r.positionName }))).sort(byName),
    evaluators: distinct(
      rows.map((r) => ({ id: r.assignment.evaluatorUserId, name: r.evaluatorName })),
    ).sort(byName),
    years: [...new Set(periods.map((p) => p.year))].sort((a, b) => b - a),
  };
}

/** Grade bands of the periods involved, highest first; a code seen twice keeps its first place. */
export async function gradeOrderFor(
  db: DbClient,
  facts: ReportFact[],
): Promise<{ code: string; label: string }[]> {
  const versionIds = [
    ...new Set(facts.map((f) => f.gradingScaleVersionId).filter((v): v is string => !!v)),
  ];
  if (versionIds.length === 0) return [];
  const items = await db.gradingScaleItem.findMany({
    where: { versionId: { in: versionIds } },
    orderBy: [{ minScore: 'desc' }],
  });
  return distinct(items.map((i) => ({ id: i.code, code: i.code, label: i.label }))).map(
    ({ code, label }) => ({ code, label }),
  );
}
