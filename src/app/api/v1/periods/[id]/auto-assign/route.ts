import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { autoAssign } from '@/modules/assignments/service';

export const POST = withAuth<{ id: string }>(
  { permission: 'assignment.create' },
  async (request, ctx, { id }) =>
    Response.json({
      data: await autoAssign(prisma, ctx, id, await parseJson(request, z.unknown())),
    }),
);
