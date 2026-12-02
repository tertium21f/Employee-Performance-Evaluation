import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { getReviewDetail } from '@/modules/evaluations/review-read';

export const GET = withAuth<{ id: string }>(
  { permission: 'evaluation.view' },
  async (_request, ctx, { id }) =>
    Response.json({ data: (await getReviewDetail(prisma, ctx, id)).revisions }),
);
