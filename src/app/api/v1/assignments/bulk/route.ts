import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { assignBulk } from '@/modules/assignments/service';

export const POST = withAuth({ permission: 'assignment.create' }, async (request, ctx) =>
  Response.json(
    { data: await assignBulk(prisma, ctx, await parseJson(request, z.unknown())) },
    { status: 201 },
  ),
);
