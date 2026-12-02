import { diff, groupBy, mean, scoreStats, scoredFacts } from '../aggregate';
import type { ReportDefinition } from '../registry';
import type { ReportColumn } from '../types';

export const evaluatorScoresReport: ReportDefinition = {
  type: 'evaluator-scores',
  build: ({ facts, filters, precision, gradeOrder }) => {
    const scored = scoredFacts(facts, filters.approvedOnly);
    const overall = mean(scored.map((f) => f.finalScore!));
    const grades = [
      ...gradeOrder.map((g) => g.code),
      ...new Set(scored.map((f) => f.gradeCode).filter((c): c is string => !!c)),
    ].filter((c, i, all) => all.indexOf(c) === i);
    const columns: ReportColumn[] = [
      { key: 'evaluatorName', header: 'ผู้ประเมิน', type: 'text' },
      { key: 'count', header: 'จำนวน', type: 'number' },
      { key: 'average', header: 'เฉลี่ย', type: 'score' },
      { key: 'min', header: 'ต่ำสุด', type: 'score' },
      { key: 'max', header: 'สูงสุด', type: 'score' },
      { key: 'stdDev', header: 'ส่วนเบี่ยงเบน', type: 'score' },
      { key: 'diff', header: 'ต่างจากค่าเฉลี่ยรวม', type: 'score' },
      ...grades.map((g): ReportColumn => ({ key: `grade:${g}`, header: g, type: 'number' })),
    ];
    const rows = [...groupBy(scored, (f) => f.evaluatorUserId)].map(([evaluatorUserId, list]) => {
      const values = list.map((f) => f.finalScore!);
      const s = scoreStats(values, precision);
      return {
        id: evaluatorUserId,
        evaluatorName: list[0]!.evaluatorName,
        count: s.count,
        average: s.average,
        min: s.min,
        max: s.max,
        stdDev: s.stdDev,
        diff: diff(mean(values), overall, precision),
        ...Object.fromEntries(
          grades.map((g) => [`grade:${g}`, list.filter((f) => f.gradeCode === g).length]),
        ),
      };
    });
    return { columns, rows };
  },
};
