import type { EvaluationStatus } from '@/modules/evaluations/workflow';

/** Client-safe report types and constants (no server imports). */

export const SCORED_STATUSES: readonly EvaluationStatus[] = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
];

export interface FactSection {
  sectionId: string;
  title: string;
  sortOrder: number;
  weight: string;
  rawScore: string | null;
}

/** One evaluation document as reports see it: snapshot columns, scores hidden per D-54. */
export interface ReportFact {
  id: string;
  status: EvaluationStatus;
  periodId: string;
  periodCode: string;
  periodName: string;
  periodYear: number;
  periodStatus: 'OPEN' | 'CLOSED' | 'ARCHIVED';
  gradingScaleVersionId: string | null;
  dueDate: string;
  approvalDueDate: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentId: string;
  departmentName: string;
  positionId: string;
  positionName: string;
  evaluatorUserId: string;
  evaluatorName: string;
  approverUserId: string | null;
  approverName: string | null;
  templateVersionId: string;
  templateName: string;
  templateVersionNo: number;
  scoreVisible: boolean;
  finalScore: string | null;
  gradeCode: string | null;
  gradeLabel: string | null;
  sections: FactSection[];
  submittedAt: string | null;
  approvedAt: string | null;
}

export type ColumnType = 'text' | 'number' | 'score' | 'percent' | 'date' | 'datetime' | 'status';
