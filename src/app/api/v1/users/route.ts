import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseInput } from '@/lib/errors';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { listUsersQuery } from '@/modules/users/schemas';
import { createUser, listUsers } from '@/modules/users/service';

export const GET = withAuth({ permission: 'user.view' }, async (request) => {
  const q = parseInput(listUsersQuery, Object.fromEntries(new URL(request.url).searchParams));
  const { items, total } = await listUsers(prisma, q);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth({ permission: 'user.create' }, async (request, ctx) => {
  const { id } = await createUser(prisma, ctx, await parseJson(request, z.unknown()));
  return Response.json({ id }, { status: 201 });
});
