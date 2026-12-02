import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { deleteEmployee, getEmployee, updateEmployee } from '@/modules/organization/employees';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'employee.view' }, async (_r, ctx, { id }) =>
  Response.json({ data: await getEmployee(prisma, ctx, id) }),
);

export const PATCH = withAuth<Params>(
  { permission: 'employee.edit' },
  async (request, ctx, { id }) => {
    await updateEmployee(prisma, ctx, id, await parseJson(request, z.unknown()));
    return Response.json({ data: await getEmployee(prisma, ctx, id) });
  },
);

export const DELETE = withAuth<Params>(
  { permission: 'employee.delete' },
  async (_r, ctx, { id }) => {
    await deleteEmployee(prisma, ctx, id);
    return new Response(null, { status: 204 });
  },
);
