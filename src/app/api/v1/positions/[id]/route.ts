import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { deletePosition, getPosition, updatePosition } from '@/modules/organization/positions';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'position.view' }, async (_r, _c, { id }) =>
  Response.json({ data: await getPosition(prisma, id) }),
);

export const PATCH = withAuth<Params>(
  { permission: 'position.edit' },
  async (request, ctx, { id }) => {
    await updatePosition(prisma, ctx, id, await parseJson(request, z.unknown()));
    return Response.json({ data: await getPosition(prisma, id) });
  },
);

export const DELETE = withAuth<Params>(
  { permission: 'position.delete' },
  async (_r, ctx, { id }) => {
    await deletePosition(prisma, ctx, id);
    return new Response(null, { status: 204 });
  },
);
