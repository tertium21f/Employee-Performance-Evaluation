import { AppError } from '@/lib/errors';
import { completionReport } from './definitions/completion';
import { departmentReport } from './definitions/department';
import { employeeReport } from './definitions/employee';
import { evaluatorScoresReport } from './definitions/evaluator-scores';
import { gradesReport } from './definitions/grades';
import { outstandingReport } from './definitions/outstanding';
import { sectionsReport } from './definitions/sections';
import { trendReport } from './definitions/trend';
import type { ReportFilters } from './facts';
import type { ReportColumn, ReportFact, ReportRow, ReportType } from './types';

export interface ReportContext {
  facts: ReportFact[];
  filters: ReportFilters;
  precision: number;
  gradeOrder: { code: string; label: string }[];
  today: string;
}
export interface ReportDefinition {
  type: ReportType;
  build(c: ReportContext): { columns: ReportColumn[]; rows: ReportRow[] };
}

const DEFINITIONS: Partial<Record<ReportType, ReportDefinition>> = Object.fromEntries(
  [
    employeeReport,
    departmentReport,
    completionReport,
    gradesReport,
    evaluatorScoresReport,
    trendReport,
    sectionsReport,
    outstandingReport,
  ].map((d) => [d.type, d]),
);

export function getDefinition(type: string): ReportDefinition {
  const d = Object.hasOwn(DEFINITIONS, type) ? DEFINITIONS[type as ReportType] : undefined;
  if (!d) throw new AppError('NOT_FOUND');
  return d;
}
