import { z } from 'zod';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { deleteRole, listRoles, updateRole } from '@/modules/rbac/service';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'role.view' }, async (_req, _ctx, { id }) => {
  const role = (await listRoles(prisma)).find((r) => r.id === id);
  if (!role) throw new AppError('NOT_FOUND');
  return Response.json({ data: role });
});

export const PATCH = withAuth<Params>(
  { permission: 'role.manage' },
  async (request, ctx, { id }) => {
    await updateRole(prisma, ctx, id, await parseJson(request, z.unknown()));
    return new Response(null, { status: 204 });
  },
);

export const DELETE = withAuth<Params>({ permission: 'role.manage' }, async (_req, ctx, { id }) => {
  await deleteRole(prisma, ctx, id);
  return new Response(null, { status: 204 });
});
