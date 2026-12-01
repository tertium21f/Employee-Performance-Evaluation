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

export const REPORT_TYPES = [
  'employee',
  'department',
  'completion',
  'grades',
  'evaluator-scores',
  'trend',
  'sections',
  'outstanding',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export interface ReportColumn {
  key: string;
  header: string;
  type: ColumnType;
  sortable?: boolean;
}
/** A row may carry keys that are not columns (e.g. `id` for links). */
export type ReportRow = Record<string, string | number | null>;

export interface ReportResult {
  type: ReportType;
  title: string;
  description: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  total: number;
  page: number;
  pageSize: number;
  sort: string | null;
  dir: 'asc' | 'desc';
  basis: 'SCORED' | 'APPROVED';
  /** true when the report has score statistics (the approved-only switch applies). */
  scored: boolean;
  /** scoring.decimalPrecision the numbers were rounded to; the UI shows that many places. */
  precision: number;
}

export const REPORT_META: Record<
  ReportType,
  {
    title: string;
    description: string;
    defaultSort: string | null;
    defaultDir: 'asc' | 'desc';
    scored: boolean;
    /** filters the report ignores (trend spans periods). */
    ignores?: ('periodId' | 'status')[];
  }
> = {
  employee: {
    title: 'Employee Evaluation Report',
    description: 'ผลการประเมินรายพนักงาน: คะแนน เกรด สถานะ และวันที่ส่ง/อนุมัติ',
    defaultSort: 'employeeCode',
    defaultDir: 'asc',
    scored: false,
  },
  department: {
    title: 'Department Evaluation Summary',
    description: 'สรุปรายแผนก: ความคืบหน้าและสถิติคะแนน',
    defaultSort: 'departmentName',
    defaultDir: 'asc',
    scored: true,
  },
  completion: {
    title: 'Evaluation Completion Report',
    description: 'ความคืบหน้ารายผู้ประเมิน และงานที่เลยกำหนด',
    defaultSort: 'completionRate',
    defaultDir: 'asc',
    scored: false,
  },
  grades: {
    title: 'Grade Distribution Report',
    description: 'จำนวนและสัดส่วนพนักงานในแต่ละเกรด',
    defaultSort: null,
    defaultDir: 'asc',
    scored: true,
  },
  'evaluator-scores': {
    title: 'Evaluator Score Distribution',
    description: 'การกระจายคะแนนรายผู้ประเมิน เทียบกับค่าเฉลี่ยรวม',
    defaultSort: 'evaluatorName',
    defaultDir: 'asc',
    scored: true,
  },
  trend: {
    title: 'Employee Performance Trend',
    description: 'คะแนนของพนักงานแต่ละคนในแต่ละรอบ และการเปลี่ยนแปลงล่าสุด',
    defaultSort: 'employeeCode',
    defaultDir: 'asc',
    scored: true,
    ignores: ['periodId'],
  },
  sections: {
    title: 'Section Score Analysis',
    description: 'คะแนนเฉลี่ยราย Section ของแต่ละแบบประเมิน',
    defaultSort: null,
    defaultDir: 'asc',
    scored: true,
  },
  outstanding: {
    title: 'Outstanding Evaluation Report',
    description: 'แบบประเมินที่ยังไม่อนุมัติ: รอใคร และเลยกำหนดกี่วัน',
    defaultSort: 'daysOverdue',
    defaultDir: 'desc',
    scored: false,
  },
};
