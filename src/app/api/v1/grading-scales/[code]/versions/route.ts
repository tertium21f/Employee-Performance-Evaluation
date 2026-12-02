import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { createGradingVersion } from '@/modules/grading/admin';

export const POST = withAuth<{ code: string }>(
  { permission: 'grading.manage' },
  async (request, ctx, { code }) =>
    Response.json({
      data: await createGradingVersion(prisma, ctx, code, await parseJson(request, z.unknown())),
    }),
);
