import { z } from 'zod';
import { bangkokDateOf } from '@/lib/dates';
import { parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import type { EvaluationStatus } from '@/modules/evaluations/workflow';
import type { AuthContext } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';
import {
  countStatuses,
  daysOverdue,
  gradeDistribution,
  groupBy,
  isOverdue,
  scoreStats,
  scoredFacts,
  waitingOn,
  type GradeBucket,
  type ScoreStats,
  type StatusCounts,
} from './aggregate';
import {
  gradeOrderFor,
  loadFacts,
  loadFilterOptions,
  reportFilterSchema,
  type FilterOptions,
} from './facts';

export const dashboardQuery = reportFilterSchema.extend({
  periodId: z
    .union([z.literal('all'), z.uuid()])
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export interface DashboardData {
  periodId: string | null;
  precision: number;
  basis: 'SCORED' | 'APPROVED';
  counts: StatusCounts;
  score: ScoreStats;
  departmentScores: { departmentId: string; departmentName: string; stats: ScoreStats }[];
  grades: GradeBucket[];
  departmentProgress: { departmentId: string; departmentName: string; counts: StatusCounts }[];
  evaluatorProgress: {
    evaluatorUserId: string;
    evaluatorName: string;
    counts: StatusCounts;
    overdue: number;
  }[];
  overdue: {
    id: string;
    employeeCode: string;
    employeeName: string;
    departmentName: string;
    evaluatorName: string;
    approverName: string | null;
    status: EvaluationStatus;
    due: string;
    daysOverdue: number;
    waitingFor: 'EVALUATOR' | 'APPROVER';
  }[];
}

const OVERDUE_LIMIT = 20;
const rateOf = (c: StatusCounts) => (c.completionRate === null ? -1 : Number(c.completionRate));

export async function getDashboard(
  db: DbClient,
  ctx: AuthContext,
  raw: unknown,
  o: { options?: FilterOptions } = {},
): Promise<DashboardData> {
  const q = parseInput(dashboardQuery, raw);
  let periodId: string | null = q.periodId === 'all' ? null : (q.periodId ?? null);
  if (q.periodId === undefined) {
    // default: the viewer's latest open period, else their latest period
    const { periods } = o.options ?? (await loadFilterOptions(db, ctx));
    periodId = (periods.find((p) => p.status === 'OPEN') ?? periods[0])?.id ?? null;
  }
  const precision = await getSetting(db, 'scoring.decimalPrecision');
  const facts =
    q.periodId === undefined && periodId === null
      ? []
      : await loadFacts(db, ctx, { ...q, periodId: periodId ?? undefined });
  const scored = scoredFacts(facts, q.approvedOnly);
  const today = bangkokDateOf(new Date());
  const statsOf = (list: typeof facts) =>
    scoreStats(
      scoredFacts(list, q.approvedOnly).map((f) => f.finalScore!),
      precision,
    );
  const byName = (a: { departmentName: string }, b: { departmentName: string }) =>
    a.departmentName.localeCompare(b.departmentName, 'th');

  const departments = [...groupBy(facts, (f) => f.departmentId)].map(([departmentId, list]) => ({
    departmentId,
    departmentName: list[0]!.departmentName,
    list,
  }));
  return {
    periodId,
    precision,
    basis: q.approvedOnly ? 'APPROVED' : 'SCORED',
    counts: countStatuses(facts, precision),
    score: statsOf(facts),
    departmentScores: departments
      .map((d) => ({
        departmentId: d.departmentId,
        departmentName: d.departmentName,
        stats: statsOf(d.list),
      }))
      .sort(byName),
    grades:
      facts.length === 0
        ? []
        : gradeDistribution(scored, await gradeOrderFor(db, facts), precision),
    departmentProgress: departments
      .map((d) => ({
        departmentId: d.departmentId,
        departmentName: d.departmentName,
        counts: countStatuses(d.list, precision),
      }))
      .sort(byName),
    evaluatorProgress: [...groupBy(facts, (f) => f.evaluatorUserId)]
      .map(([evaluatorUserId, list]) => ({
        evaluatorUserId,
        evaluatorName: list[0]!.evaluatorName,
        counts: countStatuses(list, precision),
        overdue: list.filter((f) => isOverdue(f, today)).length,
      }))
      .sort(
        (a, b) =>
          rateOf(a.counts) - rateOf(b.counts) ||
          a.evaluatorName.localeCompare(b.evaluatorName, 'th'),
      ),
    overdue: facts
      .filter((f) => isOverdue(f, today))
      .map((f) => {
        const w = waitingOn(f)!;
        return {
          id: f.id,
          employeeCode: f.employeeCode,
          employeeName: f.employeeName,
          departmentName: f.departmentName,
          evaluatorName: f.evaluatorName,
          approverName: f.approverName,
          status: f.status,
          due: w.due,
          daysOverdue: daysOverdue(w.due, today),
          waitingFor: w.who,
        };
      })
      .sort((a, b) => b.daysOverdue - a.daysOverdue || a.employeeCode.localeCompare(b.employeeCode))
      .slice(0, OVERDUE_LIMIT),
  };
}
