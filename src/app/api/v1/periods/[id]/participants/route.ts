import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { parseInput } from '@/lib/errors';
import { searchParamsToObject } from '@/lib/list-query';
import { addParticipants, listParticipants, listParticipantsQuery } from '@/modules/periods/setup';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'period.view' }, async (request, ctx, { id }) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(listParticipantsQuery, raw);
  const { items, total } = await listParticipants(prisma, ctx, id, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth<Params>({ permission: 'period.edit' }, async (request, ctx, { id }) =>
  Response.json({
    data: await addParticipants(prisma, ctx, id, await parseJson(request, z.unknown())),
  }),
);
