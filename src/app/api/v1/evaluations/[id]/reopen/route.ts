import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { reopenEvaluation } from '@/modules/evaluations/review';

export const POST = withAuth<{ id: string }>(
  { permission: 'evaluation.reopen' },
  async (request, ctx, { id }) =>
    Response.json({
      data: await reopenEvaluation(prisma, ctx, id, await parseJson(request, z.unknown())),
    }),
);
