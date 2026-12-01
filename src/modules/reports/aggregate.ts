import Decimal from 'decimal.js';
import type { ColumnType, ReportFact } from './types';
import { SCORED_STATUSES } from './types';

/** Pure aggregation helpers (no server imports). Rounding: ROUND_HALF_UP once, at the end (D-08). */

const round = (d: Decimal, precision: number) =>
  d.toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toFixed(precision);

export interface StatusCounts {
  total: number;
  notStarted: number;
  inProgress: number;
  submitted: number;
  awaitingApproval: number;
  approved: number;
  completionRate: string | null;
}

export function percent(part: number, whole: number, precision: number): string | null {
  return whole === 0 ? null : round(new Decimal(part).mul(100).div(whole), precision);
}

export function countStatuses(facts: ReportFact[], precision: number): StatusCounts {
  const c = {
    total: facts.length,
    notStarted: 0,
    inProgress: 0,
    submitted: 0,
    awaitingApproval: 0,
    approved: 0,
  };
  for (const f of facts) {
    if (f.status === 'PENDING') c.notStarted++;
    else if (f.status === 'IN_PROGRESS' || f.status === 'RETURNED') c.inProgress++;
    if (SCORED_STATUSES.includes(f.status)) c.submitted++;
    if (f.status === 'SUBMITTED' || f.status === 'UNDER_REVIEW') c.awaitingApproval++;
    if (f.status === 'APPROVED') c.approved++;
  }
  return { ...c, completionRate: percent(c.submitted, c.total, precision) };
}

/** Documents whose score counts (D-62): scored statuses, or APPROVED only; hidden scores never count. */
export function scoredFacts(facts: ReportFact[], approvedOnly: boolean): ReportFact[] {
  return facts.filter(
    (f) =>
      f.finalScore !== null &&
      (approvedOnly ? f.status === 'APPROVED' : SCORED_STATUSES.includes(f.status)),
  );
}

export interface ScoreStats {
  count: number;
  average: string | null;
  min: string | null;
  max: string | null;
  stdDev: string | null;
}

export function scoreStats(values: string[], precision: number): ScoreStats {
  if (values.length === 0) return { count: 0, average: null, min: null, max: null, stdDev: null };
  const ds = values.map((v) => new Decimal(v));
  const mean = Decimal.sum(...ds).div(ds.length);
  const variance = Decimal.sum(...ds.map((d) => d.minus(mean).pow(2))).div(ds.length);
  return {
    count: ds.length,
    average: round(mean, precision),
    min: round(Decimal.min(...ds), precision),
    max: round(Decimal.max(...ds), precision),
    stdDev: round(variance.sqrt(), precision),
  };
}

export function groupBy<K extends string>(
  facts: ReportFact[],
  key: (f: ReportFact) => K,
): Map<K, ReportFact[]> {
  const m = new Map<K, ReportFact[]>();
  for (const f of facts) {
    const k = key(f);
    const list = m.get(k);
    if (list) list.push(f);
    else m.set(k, [f]);
  }
  return m;
}

export interface GradeBucket {
  code: string;
  label: string;
  count: number;
  percent: string | null;
}

export function gradeDistribution(
  scored: ReportFact[],
  order: { code: string; label: string }[],
  precision: number,
): GradeBucket[] {
  const buckets = new Map(order.map((g) => [g.code, { ...g, count: 0 }]));
  for (const f of scored) {
    if (!f.gradeCode) continue;
    const b = buckets.get(f.gradeCode);
    if (b) b.count++;
    else buckets.set(f.gradeCode, { code: f.gradeCode, label: f.gradeLabel ?? '', count: 1 });
  }
  const total = [...buckets.values()].reduce((s, b) => s + b.count, 0);
  return [...buckets.values()].map((b) => ({ ...b, percent: percent(b.count, total, precision) }));
}

const dayNo = (iso: string) =>
  Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

export function daysOverdue(due: string, today: string): number {
  return Math.max(0, dayNo(today) - dayNo(due));
}

const WAITING_EVALUATOR = ['PENDING', 'IN_PROGRESS', 'RETURNED'];
const WAITING_APPROVER = ['SUBMITTED', 'UNDER_REVIEW'];

/** Who holds the document now, and its due date — null once nobody does (approved / cancelled). */
export function waitingOn(f: ReportFact): { who: 'EVALUATOR' | 'APPROVER'; due: string } | null {
  if (WAITING_EVALUATOR.includes(f.status)) return { who: 'EVALUATOR', due: f.dueDate };
  if (WAITING_APPROVER.includes(f.status)) return { who: 'APPROVER', due: f.approvalDueDate };
  return null;
}

/** Late only while the period is open (D-52: closed periods are read-only). */
export function isOverdue(f: ReportFact, today: string): boolean {
  const w = waitingOn(f);
  return f.periodStatus === 'OPEN' && !!w && daysOverdue(w.due, today) > 0;
}

const NUMERIC: ColumnType[] = ['number', 'score', 'percent'];

/** Sort comparator: nulls always last; numbers by value; text in Thai collation. */
export function compareValues(
  a: unknown,
  b: unknown,
  dir: 'asc' | 'desc',
  type: ColumnType,
): number {
  const aNull = a === null || a === undefined || a === '';
  const bNull = b === null || b === undefined || b === '';
  if (aNull || bNull) return aNull === bNull ? 0 : aNull ? 1 : -1;
  const sign = dir === 'asc' ? 1 : -1;
  if (NUMERIC.includes(type)) return sign * new Decimal(String(a)).cmp(new Decimal(String(b)));
  return sign * String(a).localeCompare(String(b), 'th');
}

/** A stored score ("100", "92.5") shown at the configured precision ("100.00"). */
export function fmtScore(v: string | null, precision: number): string | null {
  return v === null ? null : round(new Decimal(v), precision);
}

/** a − b at the configured precision; null when either side is missing. */
export function diff(a: string | null, b: string | null, precision: number): string | null {
  return a === null || b === null ? null : round(new Decimal(a).minus(b), precision);
}

export function mean(values: string[]): string | null {
  return values.length === 0
    ? null
    : Decimal.sum(...values.map((v) => new Decimal(v)))
        .div(values.length)
        .toString();
}
