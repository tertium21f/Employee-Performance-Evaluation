import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { createRole, listRoles } from '@/modules/rbac/service';

export const GET = withAuth({ permission: 'role.view' }, async () =>
  Response.json({ data: await listRoles(prisma) }),
);

export const POST = withAuth({ permission: 'role.manage' }, async (request, ctx) => {
  const { id } = await createRole(prisma, ctx, await parseJson(request, z.unknown()));
  return Response.json({ id }, { status: 201 });
});
