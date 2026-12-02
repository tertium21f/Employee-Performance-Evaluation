import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { listReviewQueue, reviewQueueQuery } from '@/modules/evaluations/review-read';
import { ReviewsList } from './reviews-list';

export default async function ReviewsPage({ searchParams }: PageProps<'/reviews'>) {
  const ctx = await requirePageUser('evaluation.approve');
  const raw = searchParamsToObject(await searchParams);
  const parsed = reviewQueueQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : reviewQueueQuery.parse({});
  const [{ items, total }, periods] = await Promise.all([
    listReviewQueue(prisma, ctx, q),
    prisma.evaluationPeriod.findMany({
      where: {
        status: { not: 'DRAFT' },
        assignments: { some: { approverUserId: ctx.userId, isCancelled: false } },
      },
      select: { id: true, name: true },
      orderBy: [{ year: 'desc' }, { openDate: 'desc' }],
    }),
  ]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">ตรวจและอนุมัติ</h1>
        <p className="text-sm text-muted-foreground">แบบประเมินที่คุณเป็นผู้อนุมัติ</p>
      </div>
      <ReviewsList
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
