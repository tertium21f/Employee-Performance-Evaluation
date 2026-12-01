import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import {
  deleteDepartment,
  getDepartment,
  updateDepartment,
} from '@/modules/organization/departments';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'department.view' }, async (_r, _c, { id }) =>
  Response.json({ data: await getDepartment(prisma, id) }),
);

export const PATCH = withAuth<Params>(
  { permission: 'department.edit' },
  async (request, ctx, { id }) => {
    await updateDepartment(prisma, ctx, id, await parseJson(request, z.unknown()));
    return Response.json({ data: await getDepartment(prisma, id) });
  },
);

export const DELETE = withAuth<Params>(
  { permission: 'department.delete' },
  async (_r, ctx, { id }) => {
    await deleteDepartment(prisma, ctx, id);
    return new Response(null, { status: 204 });
  },
);
