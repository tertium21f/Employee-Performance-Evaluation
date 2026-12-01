import { prisma } from '@/lib/db';
import { parseInput } from '@/lib/errors';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import { historyQuery, listHistory } from '@/modules/evaluations/history';

export const GET = withAuth({ permission: 'evaluation.view' }, async (request, ctx) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(historyQuery, raw);
  const { items, total } = await listHistory(prisma, ctx, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});
