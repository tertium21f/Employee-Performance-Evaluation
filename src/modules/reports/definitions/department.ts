import { countStatuses, groupBy, scoreStats, scoredFacts } from '../aggregate';
import type { ReportDefinition } from '../registry';

export const departmentReport: ReportDefinition = {
  type: 'department',
  build: ({ facts, filters, precision }) => ({
    columns: [
      { key: 'departmentName', header: 'แผนก', type: 'text' },
      { key: 'total', header: 'ต้องประเมิน', type: 'number' },
      { key: 'submitted', header: 'ส่งแล้ว', type: 'number' },
      { key: 'approved', header: 'อนุมัติแล้ว', type: 'number' },
      { key: 'completionRate', header: '% เสร็จ', type: 'percent' },
      { key: 'count', header: 'จำนวนที่มีคะแนน', type: 'number' },
      { key: 'average', header: 'เฉลี่ย', type: 'score' },
      { key: 'min', header: 'ต่ำสุด', type: 'score' },
      { key: 'max', header: 'สูงสุด', type: 'score' },
    ],
    rows: [...groupBy(facts, (f) => f.departmentId)].map(([departmentId, list]) => {
      const c = countStatuses(list, precision);
      const s = scoreStats(
        scoredFacts(list, filters.approvedOnly).map((f) => f.finalScore!),
        precision,
      );
      return {
        id: departmentId,
        departmentName: list[0]!.departmentName,
        total: c.total,
        submitted: c.submitted,
        approved: c.approved,
        completionRate: c.completionRate,
        count: s.count,
        average: s.average,
        min: s.min,
        max: s.max,
      };
    }),
  }),
};
