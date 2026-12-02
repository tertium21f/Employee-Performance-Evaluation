import { diff, fmtScore, groupBy, scoredFacts } from '../aggregate';
import type { ReportDefinition } from '../registry';
import type { ReportColumn } from '../types';

export const trendReport: ReportDefinition = {
  type: 'trend',
  build: ({ facts, filters, precision }) => {
    const periods = [
      ...new Map(
        facts.map((f) => [
          f.periodId,
          { id: f.periodId, name: f.periodName, year: f.periodYear, code: f.periodCode },
        ]),
      ).values(),
    ].sort((a, b) => a.year - b.year || a.code.localeCompare(b.code));
    const order = new Map(periods.map((p, i) => [p.id, i]));
    const scored = new Map(scoredFacts(facts, filters.approvedOnly).map((f) => [f.id, f]));
    const columns: ReportColumn[] = [
      { key: 'employeeCode', header: 'รหัส', type: 'text' },
      { key: 'employeeName', header: 'พนักงาน', type: 'text' },
      { key: 'departmentName', header: 'แผนก (ล่าสุด)', type: 'text' },
      ...periods.map((p): ReportColumn => ({
        key: `period:${p.id}`,
        header: p.name,
        type: 'score',
      })),
      { key: 'change', header: 'เปลี่ยนแปลง', type: 'score' },
    ];
    const rows = [...groupBy(facts, (f) => f.employeeId)].map(([employeeId, list]) => {
      const byPeriod = [...list].sort((a, b) => order.get(a.periodId)! - order.get(b.periodId)!);
      const latest = byPeriod.at(-1)!;
      const values = byPeriod
        .map((f) => scored.get(f.id)?.finalScore ?? null)
        .filter((v): v is string => v !== null);
      return {
        id: employeeId,
        employeeCode: latest.employeeCode,
        employeeName: latest.employeeName,
        departmentName: latest.departmentName,
        ...Object.fromEntries(
          byPeriod.map((f) => [
            `period:${f.periodId}`,
            fmtScore(scored.get(f.id)?.finalScore ?? null, precision),
          ]),
        ),
        // compare the latest period with the previous scored one; empty while the latest has no score
        change:
          values.length < 2 || !scored.get(latest.id)
            ? null
            : diff(values.at(-1)!, values.at(-2)!, precision),
      };
    });
    return { columns, rows };
  },
};
