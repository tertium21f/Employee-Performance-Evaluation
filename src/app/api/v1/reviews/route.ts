import { prisma } from '@/lib/db';
import { parseInput } from '@/lib/errors';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import { listReviewQueue, reviewQueueQuery } from '@/modules/evaluations/review-read';

export const GET = withAuth({ permission: 'evaluation.approve' }, async (request, ctx) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(reviewQueueQuery, raw);
  const { items, total } = await listReviewQueue(prisma, ctx, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});
