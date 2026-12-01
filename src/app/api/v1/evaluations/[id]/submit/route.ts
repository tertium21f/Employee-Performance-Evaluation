import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { submitEvaluation } from '@/modules/evaluations/submit';

export const POST = withAuth<{ id: string }>(
  { permission: 'evaluation.submit' },
  async (request, ctx, { id }) =>
    Response.json({
      data: await submitEvaluation(prisma, ctx, id, await parseJson(request, z.unknown())),
    }),
);
