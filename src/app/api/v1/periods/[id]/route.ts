import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { deletePeriod, getPeriod, updatePeriod } from '@/modules/periods/periods';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'period.view' }, async (_r, _c, { id }) =>
  Response.json({ data: await getPeriod(prisma, id) }),
);

export const PATCH = withAuth<Params>(
  { permission: 'period.edit' },
  async (request, ctx, { id }) => {
    await updatePeriod(prisma, ctx, id, await parseJson(request, z.unknown()));
    return Response.json({ data: await getPeriod(prisma, id) });
  },
);

export const DELETE = withAuth<Params>({ permission: 'period.delete' }, async (_r, ctx, { id }) => {
  await deletePeriod(prisma, ctx, id);
  return new Response(null, { status: 204 });
});
