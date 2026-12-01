import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { parseInput } from '@/lib/errors';
import { searchParamsToObject } from '@/lib/list-query';
import { assignManual, listAssignments, listAssignmentsQuery } from '@/modules/assignments/service';

export const GET = withAuth({ permission: 'assignment.view' }, async (request, ctx) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(listAssignmentsQuery, raw);
  const { items, total } = await listAssignments(prisma, ctx, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth({ permission: 'assignment.create' }, async (request, ctx) =>
  Response.json(await assignManual(prisma, ctx, await parseJson(request, z.unknown())), {
    status: 201,
  }),
);
