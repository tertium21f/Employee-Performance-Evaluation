import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { parseInput } from '@/lib/errors';
import { searchParamsToObject } from '@/lib/list-query';
import { createPeriod, listPeriods, listPeriodsQuery } from '@/modules/periods/periods';

export const GET = withAuth({ permission: 'period.view' }, async (request) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(listPeriodsQuery, raw);
  const { items, total } = await listPeriods(prisma, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth({ permission: 'period.create' }, async (request, ctx) =>
  Response.json(await createPeriod(prisma, ctx, await parseJson(request, z.unknown())), {
    status: 201,
  }),
);
