import { describe, expect, it } from 'vitest';
import {
  compareValues,
  countStatuses,
  daysOverdue,
  gradeDistribution,
  groupBy,
  isOverdue,
  scoreStats,
  scoredFacts,
} from '@/modules/reports/aggregate';
import type { ReportFact } from '@/modules/reports/types';

let n = 0;
export const fact = (p: Partial<ReportFact> = {}): ReportFact => ({
  id: `f${++n}`,
  status: 'PENDING',
  periodId: 'p1',
  periodCode: 'P1',
  periodName: 'รอบ 1',
  periodYear: 2026,
  periodStatus: 'OPEN',
  gradingScaleVersionId: null,
  dueDate: '2026-12-15',
  approvalDueDate: '2026-12-31',
  employeeId: `e${n}`,
  employeeCode: `E${n}`,
  employeeName: `พนักงาน ${n}`,
  departmentId: 'd1',
  departmentName: 'คลัง',
  positionId: 'pos1',
  positionName: 'Picker',
  evaluatorUserId: 'u1',
  evaluatorName: 'หัวหน้า',
  approverUserId: 'u2',
  approverName: 'ผู้อนุมัติ',
  templateVersionId: 't1',
  templateName: 'แบบ',
  templateVersionNo: 1,
  scoreVisible: true,
  finalScore: null,
  gradeCode: null,
  gradeLabel: null,
  sections: [],
  submittedAt: null,
  approvedAt: null,
  ...p,
});

describe('countStatuses', () => {
  it('is all zero with no completion rate for no facts (Review Focus 3)', () => {
    expect(countStatuses([], 2)).toEqual({
      total: 0,
      notStarted: 0,
      inProgress: 0,
      submitted: 0,
      awaitingApproval: 0,
      approved: 0,
      completionRate: null,
    });
  });
  it('counts each bucket', () => {
    const facts = (['PENDING', 'RETURNED', 'UNDER_REVIEW', 'APPROVED'] as const).map((status) =>
      fact({ status }),
    );
    expect(countStatuses(facts, 2)).toEqual({
      total: 4,
      notStarted: 1,
      inProgress: 1,
      submitted: 2,
      awaitingApproval: 1,
      approved: 1,
      completionRate: '50.00',
    });
  });
});

describe('scoreStats (Review Focus 4)', () => {
  it('rounds half up once at the end', () => {
    expect(scoreStats(['80.125', '80.125', '80.13'], 2).average).toBe('80.13');
  });
  it('is empty for no values', () => {
    expect(scoreStats([], 2)).toEqual({
      count: 0,
      average: null,
      min: null,
      max: null,
      stdDev: null,
    });
  });
  it('gives min, max and population std dev', () => {
    expect(scoreStats(['80', '90'], 2)).toEqual({
      count: 2,
      average: '85.00',
      min: '80.00',
      max: '90.00',
      stdDev: '5.00',
    });
  });
});

describe('scoredFacts', () => {
  const facts = [
    fact({ status: 'SUBMITTED', finalScore: '70' }),
    fact({ status: 'APPROVED', finalScore: '90' }),
    fact({ status: 'APPROVED', finalScore: null, scoreVisible: false }),
    fact({ status: 'IN_PROGRESS' }),
  ];
  it('keeps documents with a visible score', () => {
    expect(scoredFacts(facts, false).map((f) => f.finalScore)).toEqual(['70', '90']);
  });
  it('keeps only approved ones when asked', () => {
    expect(scoredFacts(facts, true).map((f) => f.finalScore)).toEqual(['90']);
  });
});

describe('gradeDistribution (Review Focus 4)', () => {
  const order = [
    { code: 'A+', label: 'ดีเยี่ยม' },
    { code: 'A', label: 'ดีมาก' },
    { code: 'B', label: 'ดี' },
  ];
  it('follows the grading order and keeps empty bands', () => {
    const scored = [
      fact({ finalScore: '70', gradeCode: 'B', gradeLabel: 'ดี' }),
      fact({ finalScore: '99', gradeCode: 'A+', gradeLabel: 'ดีเยี่ยม' }),
    ];
    expect(gradeDistribution(scored, order, 2)).toEqual([
      { code: 'A+', label: 'ดีเยี่ยม', count: 1, percent: '50.00' },
      { code: 'A', label: 'ดีมาก', count: 0, percent: '0.00' },
      { code: 'B', label: 'ดี', count: 1, percent: '50.00' },
    ]);
  });
  it('appends unknown grades and has no percent with nothing scored', () => {
    expect(
      gradeDistribution(
        [fact({ finalScore: '1', gradeCode: 'X', gradeLabel: 'แปลก' })],
        order,
        2,
      ).at(-1),
    ).toEqual({ code: 'X', label: 'แปลก', count: 1, percent: '100.00' });
    expect(gradeDistribution([], order, 2).every((g) => g.percent === null && g.count === 0)).toBe(
      true,
    );
  });
});

describe('compareValues (Review Focus 4)', () => {
  const sort = (values: (string | null)[], dir: 'asc' | 'desc', type = 'score' as const) =>
    [...values].sort((a, b) => compareValues(a, b, dir, type));
  it('compares numeric strings as numbers with nulls last', () => {
    expect(sort([null, '9', '10'], 'asc')).toEqual(['9', '10', null]);
    expect(sort(['9', null, '10'], 'desc')).toEqual(['10', '9', null]);
  });
  it('sorts Thai text', () => {
    expect([...['ข', 'ก', 'ค']].sort((a, b) => compareValues(a, b, 'asc', 'text'))).toEqual([
      'ก',
      'ข',
      'ค',
    ]);
  });
});

describe('overdue', () => {
  it('counts whole days', () => {
    expect(daysOverdue('2026-11-28', '2026-12-01')).toBe(3);
    expect(daysOverdue('2026-12-05', '2026-12-01')).toBe(0);
  });
  it('uses the evaluator due date or the approval due date, only in open periods', () => {
    const today = '2026-12-20';
    expect(isOverdue(fact({ status: 'IN_PROGRESS' }), today)).toBe(true);
    expect(isOverdue(fact({ status: 'SUBMITTED' }), today)).toBe(false);
    expect(isOverdue(fact({ status: 'SUBMITTED' }), '2027-01-02')).toBe(true);
    expect(isOverdue(fact({ status: 'APPROVED' }), '2027-01-02')).toBe(false);
    expect(isOverdue(fact({ status: 'PENDING', periodStatus: 'CLOSED' }), today)).toBe(false);
  });
});

describe('groupBy', () => {
  it('keeps first-seen order', () => {
    const g = groupBy(
      [fact({ departmentId: 'b' }), fact({ departmentId: 'a' }), fact({ departmentId: 'b' })],
      (f) => f.departmentId,
    );
    expect([...g.keys()]).toEqual(['b', 'a']);
    expect(g.get('b')).toHaveLength(2);
  });
});
