import type { StatusCounts } from '@/modules/reports/aggregate';

/** Progress per department / evaluator: counts plus a completion bar (same look as My Evaluations). */
export function ProgressTable({
  rows,
  nameHeader,
  showOverdue,
  testId,
}: {
  rows: { key: string; name: string; counts: StatusCounts; overdue?: number }[];
  nameHeader: string;
  showOverdue?: boolean;
  testId?: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">ไม่มีข้อมูล</p>;
  return (
    <div className="overflow-x-auto" data-testid={testId}>
      <table className="w-full min-w-[28rem] text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-2 font-medium">{nameHeader}</th>
            <th className="py-2 text-right font-medium">ทั้งหมด</th>
            <th className="py-2 text-right font-medium">ส่งแล้ว</th>
            <th className="py-2 text-right font-medium">อนุมัติ</th>
            {showOverdue && <th className="py-2 text-right font-medium">เลยกำหนด</th>}
            <th className="w-36 py-2 pl-4 font-medium">ความคืบหน้า</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pct = r.counts.completionRate === null ? 0 : Number(r.counts.completionRate);
            return (
              <tr key={r.key} className="border-b last:border-b-0">
                <td className="py-2">{r.name}</td>
                <td className="py-2 text-right tabular-nums">{r.counts.total}</td>
                <td className="py-2 text-right tabular-nums">{r.counts.submitted}</td>
                <td className="py-2 text-right tabular-nums">{r.counts.approved}</td>
                {showOverdue && (
                  <td
                    className={
                      'py-2 text-right tabular-nums' +
                      (r.overdue ? ' font-medium text-destructive' : '')
                    }
                  >
                    {r.overdue ?? 0}
                  </td>
                )}
                <td className="py-2 pl-4">
                  <div className="flex items-center gap-2">
                    <div
                      className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-label={`ความคืบหน้า ${r.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                    >
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-14 text-right text-xs tabular-nums">
                      {r.counts.completionRate === null ? '—' : `${r.counts.completionRate}%`}
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
