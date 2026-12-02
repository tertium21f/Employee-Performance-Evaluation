import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { keepValid } from '@/lib/query-params';
import { IgnoredFilters } from '@/components/ignored-filters';
import { requirePageUser } from '@/modules/auth/session';
import { historyQuery, listHistory } from '@/modules/evaluations/history';
import { evaluationScopeWhere } from '@/modules/evaluations/scope';
import { HistoryList } from './history-list';

export default async function HistoryPage({ searchParams }: PageProps<'/history'>) {
  const ctx = await requirePageUser('evaluation.view');
  const raw = searchParamsToObject(await searchParams);
  const { query: valid, dropped } = keepValid(historyQuery, raw);
  const q = historyQuery.parse(valid);
  const visible = {
    AND: [
      evaluationScopeWhere(ctx),
      { status: { notIn: ['PENDING' as const, 'CANCELLED' as const] } },
    ],
  };
  const [{ items, total }, periods, departments] = await Promise.all([
    listHistory(prisma, ctx, q),
    prisma.evaluationPeriod.findMany({
      where: { status: { not: 'DRAFT' }, assignments: { some: { evaluation: visible } } },
      select: { id: true, name: true, year: true },
      orderBy: [{ year: 'desc' }, { openDate: 'desc' }],
    }),
    prisma.evaluation.findMany({
      where: visible,
      distinct: ['departmentId'],
      select: { departmentId: true, departmentName: true },
      orderBy: { departmentName: 'asc' },
    }),
  ]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">ประวัติการประเมิน</h1>
        <p className="text-sm text-muted-foreground">ผลการประเมินย้อนหลัง แสดงข้อมูล ณ วันที่ประเมิน</p>
      </div>
      <IgnoredFilters keys={dropped} />
      <HistoryList
        items={items}
        total={total}
        query={{
          page: q.page,
          pageSize: q.pageSize,
          search: q.search ?? '',
          status: q.status,
          periodId: q.periodId,
          departmentId: q.departmentId,
          employeeId: q.employeeId,
          year: q.year,
        }}
        periods={periods}
        years={[...new Set(periods.map((p) => p.year))]}
        departments={departments.map((d) => ({ id: d.departmentId, name: d.departmentName }))}
      />
    </div>
  );
}
