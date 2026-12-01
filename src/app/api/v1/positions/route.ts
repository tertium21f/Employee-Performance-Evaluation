import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import {
  createPosition,
  listPositions,
  listPositionsQuery,
} from '@/modules/organization/positions';
import { parseInput } from '@/lib/errors';

export const GET = withAuth({ permission: 'position.view' }, async (request) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(listPositionsQuery, raw);
  const { items, total } = await listPositions(prisma, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth({ permission: 'position.create' }, async (request, ctx) => {
  const { id } = await createPosition(prisma, ctx, await parseJson(request, z.unknown()));
  return Response.json({ id }, { status: 201 });
});
