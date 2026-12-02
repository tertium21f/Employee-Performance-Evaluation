import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { returnEvaluation } from '@/modules/evaluations/review';

export const POST = withAuth<{ id: string }>(
  { permission: 'evaluation.approve' },
  async (request, ctx, { id }) =>
    Response.json({
      data: await returnEvaluation(prisma, ctx, id, await parseJson(request, z.unknown())),
    }),
);
