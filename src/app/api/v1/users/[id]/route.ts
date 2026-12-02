import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { getUser, updateUser } from '@/modules/users/service';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'user.view' }, async (_request, _ctx, { id }) =>
  Response.json({ data: await getUser(prisma, id) }),
);

export const PATCH = withAuth<Params>({ permission: 'user.edit' }, async (request, ctx, { id }) => {
  await updateUser(prisma, ctx, id, await parseJson(request, z.unknown()));
  return Response.json({ data: await getUser(prisma, id) });
});
