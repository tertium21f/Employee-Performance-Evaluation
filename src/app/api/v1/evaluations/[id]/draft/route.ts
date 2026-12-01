import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { saveDraft } from '@/modules/evaluations/draft';

export const PUT = withAuth<{ id: string }>(
  { permission: 'evaluation.edit' },
  async (request, ctx, { id }) =>
    Response.json({
      data: await saveDraft(prisma, ctx, id, await parseJson(request, z.unknown())),
    }),
);
