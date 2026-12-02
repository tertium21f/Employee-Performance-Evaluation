import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { previewScore } from '@/modules/evaluations/submit';

export const POST = withAuth<{ id: string }>(
  { permission: 'evaluation.view' },
  async (_r, ctx, { id }) => Response.json({ data: await previewScore(prisma, ctx, id) }),
);
