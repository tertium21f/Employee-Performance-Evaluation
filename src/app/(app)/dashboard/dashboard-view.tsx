'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { SimpleBarChart } from '@/components/charts/simple-bar-chart';
import { useListNavigation } from '@/components/data-table/list-toolbar';
import { ReportFilters, basisText } from '@/components/reports/report-filters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatThaiDate } from '@/lib/dates';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';
import type { DashboardData } from '@/modules/reports/dashboard';
import type { FilterOptions } from '@/modules/reports/facts';
import { ProgressTable } from './progress-table';

function Kpi({
  id,
  label,
  value,
  hint,
}: {
  id: string;
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="px-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums" data-testid={`kpi-${id}`}>
          {value}
        </p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

export function DashboardView({
  data,
  options,
  query,
  canApprove,
}: {
  data: DashboardData;
  options: FilterOptions;
  query: Record<string, string>;
  canApprove: boolean;
}) {
  // the server already rounded to scoring.decimalPrecision (D-63): show its string as-is
  const fmt = (v: string | null) => (v === null ? '—' : v);
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...query }, router.push);
  const c = data.counts;
  const current = { ...query, periodId: query.periodId ?? data.periodId ?? 'all' };
  const scoredGrades = data.grades.some((g) => g.count > 0);
  const deptScores = data.departmentScores.filter((d) => d.stats.average !== null);

  return (
    <div className="grid gap-6">
      <ReportFilters options={options} query={current} onChange={navigate} periodAllValue="all" />

      {c.total === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          ยังไม่มีแบบประเมินในเงื่อนไขนี้
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi id="total" label="พนักงานที่ต้องประเมิน" value={c.total} />
            <Kpi id="not-started" label="ยังไม่เริ่ม" value={c.notStarted} />
            <Kpi id="in-progress" label="กำลังประเมิน" value={c.inProgress} hint="รวมที่ถูกส่งกลับแก้ไข" />
            <Kpi id="submitted" label="ส่งแล้ว" value={c.submitted} />
            <Kpi id="awaiting" label="รออนุมัติ" value={c.awaitingApproval} />
            <Kpi id="approved" label="อนุมัติแล้ว" value={c.approved} />
            <Kpi
              id="completion"
              label="Completion Rate"
              value={c.completionRate === null ? '—' : `${c.completionRate}%`}
            />
            <Kpi
              id="average"
              label="คะแนนเฉลี่ย"
              value={fmt(data.score.average)}
              hint={data.score.count ? `จาก ${data.score.count} คน` : undefined}
            />
          </div>
          <p className="-mt-3 text-xs text-muted-foreground" data-testid="score-basis">
            {basisText(data.basis)}
          </p>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Grade Distribution</CardTitle>
                <CardDescription>จำนวนพนักงานในแต่ละเกรด</CardDescription>
              </CardHeader>
              <CardContent>
                {scoredGrades ? (
                  <SimpleBarChart
                    testId="grade-chart"
                    valueName="จำนวนคน"
                    data={data.grades.map((g) => ({
                      label: g.code,
                      value: g.count,
                      display: `${g.count} คน${g.percent ? ` (${g.percent}%)` : ''} · ${g.label}`,
                    }))}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">ยังไม่มีผลที่มีคะแนน</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>คะแนนเฉลี่ยรายแผนก</CardTitle>
                <CardDescription>เต็ม 100</CardDescription>
              </CardHeader>
              <CardContent>
                {deptScores.length ? (
                  <SimpleBarChart
                    testId="department-chart"
                    valueName="คะแนนเฉลี่ย"
                    max={100}
                    data={deptScores.map((d) => ({
                      label: d.departmentName,
                      value: Number(d.stats.average),
                      display: `${fmt(d.stats.average)} (${d.stats.count} คน)`,
                    }))}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">ยังไม่มีผลที่มีคะแนน</p>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>ความคืบหน้ารายแผนก</CardTitle>
              </CardHeader>
              <CardContent>
                <ProgressTable
                  testId="department-progress"
                  nameHeader="แผนก"
                  rows={data.departmentProgress.map((d) => ({
                    key: d.departmentId,
                    name: d.departmentName,
                    counts: d.counts,
                  }))}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>ความคืบหน้ารายผู้ประเมิน</CardTitle>
              </CardHeader>
              <CardContent>
                <ProgressTable
                  testId="evaluator-progress"
                  nameHeader="ผู้ประเมิน"
                  showOverdue
                  rows={data.evaluatorProgress.map((e) => ({
                    key: e.evaluatorUserId,
                    name: e.evaluatorName,
                    counts: e.counts,
                    overdue: e.overdue,
                  }))}
                />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>รายการที่เลยกำหนด</CardTitle>
              <CardDescription>เรียงจากเลยกำหนดนานที่สุด (สูงสุด 20 รายการ)</CardDescription>
            </CardHeader>
            <CardContent>
              {data.overdue.length === 0 ? (
                <p className="text-sm text-muted-foreground">ไม่มีรายการที่เลยกำหนด</p>
              ) : (
                <ul className="grid gap-2" data-testid="overdue">
                  {data.overdue.map((o) => (
                    <li
                      key={o.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm"
                    >
                      <Link
                        href={
                          o.waitingFor === 'APPROVER' && canApprove
                            ? `/reviews/${o.id}`
                            : `/history/${o.id}`
                        }
                        className="min-w-0 font-medium hover:underline"
                      >
                        {o.employeeName}{' '}
                        <span className="font-mono text-xs text-muted-foreground">
                          {o.employeeCode}
                        </span>
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {EVALUATION_STATUS_LABEL[o.status]} · รอ
                        {o.waitingFor === 'APPROVER'
                          ? `ผู้อนุมัติ (${o.approverName ?? '—'})`
                          : `ผู้ประเมิน (${o.evaluatorName})`}
                      </span>
                      <span className="text-xs font-medium text-destructive">
                        กำหนด {formatThaiDate(o.due)} · เลย {o.daysOverdue} วัน
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
