import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { listPeriods, listPeriodsQuery } from '@/modules/periods/periods';
import { can } from '@/modules/rbac/policy';
import { PeriodsTable } from './periods-table';

export default async function PeriodsPage({ searchParams }: PageProps<'/periods'>) {
  const ctx = await requirePageUser('period.view');
  const raw = searchParamsToObject(await searchParams);
  const parsed = listPeriodsQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : listPeriodsQuery.parse({});
  const [{ items, total }, years] = await Promise.all([
    listPeriods(prisma, q),
    prisma.evaluationPeriod.findMany({
      distinct: ['year'],
      select: { year: true },
      orderBy: { year: 'desc' },
    }),
  ]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Evaluation Periods</h1>
        <p className="text-sm text-muted-foreground">
          รอบการประเมิน — ตั้ง Template, เลือกผู้เข้าร่วม, มอบหมายผู้ประเมิน แล้วเปิดรอบ
        </p>
      </div>
      <PeriodsTable
        items={items}
        total={total}
        query={{
          page: q.page,
          pageSize: q.pageSize,
          search: q.search ?? '',
          status: q.status,
          year: q.year,
        }}
        years={years.map((y) => y.year)}
        canCreate={can(ctx, 'period.create')}
      />
    </div>
  );
}
