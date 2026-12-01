import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { listMyEvaluations, listMyEvaluationsQuery } from '@/modules/evaluations/read';
import { MyEvaluationsList } from './my-evaluations-list';

export default async function MyEvaluationsPage({ searchParams }: PageProps<'/my-evaluations'>) {
  const ctx = await requirePageUser('evaluation.view');
  const raw = searchParamsToObject(await searchParams);
  const parsed = listMyEvaluationsQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : listMyEvaluationsQuery.parse({});
  const [{ items, total }, periods] = await Promise.all([
    listMyEvaluations(prisma, ctx, q),
    prisma.evaluationPeriod.findMany({
      where: {
        status: { not: 'DRAFT' },
        assignments: { some: { evaluatorUserId: ctx.userId, isCancelled: false } },
      },
      select: { id: true, name: true },
      orderBy: [{ year: 'desc' }, { openDate: 'desc' }],
    }),
  ]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">แบบประเมินของฉัน</h1>
        <p className="text-sm text-muted-foreground">พนักงานที่คุณได้รับมอบหมายให้ประเมิน</p>
      </div>
      <MyEvaluationsList
        items={items}
        total={total}
        query={{
          page: q.page,
          pageSize: q.pageSize,
          search: q.search ?? '',
          status: q.status,
          periodId: q.periodId,
        }}
        periods={periods}
      />
    </div>
  );
}
