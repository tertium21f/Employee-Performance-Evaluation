import { gradeDistribution, scoredFacts } from '../aggregate';
import type { ReportDefinition } from '../registry';

export const gradesReport: ReportDefinition = {
  type: 'grades',
  build: ({ facts, filters, precision, gradeOrder }) => ({
    columns: [
      { key: 'grade', header: 'เกรด', type: 'text', sortable: false },
      { key: 'label', header: 'ความหมาย', type: 'text', sortable: false },
      { key: 'count', header: 'จำนวน', type: 'number' },
      { key: 'percent', header: 'สัดส่วน', type: 'percent' },
    ],
    rows: gradeDistribution(scoredFacts(facts, filters.approvedOnly), gradeOrder, precision).map(
      (g) => ({ id: g.code, grade: g.code, label: g.label, count: g.count, percent: g.percent }),
    ),
  }),
};
