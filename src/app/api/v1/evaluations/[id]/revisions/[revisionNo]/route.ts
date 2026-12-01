import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { withAuth } from '@/lib/route';
import { getRevision } from '@/modules/evaluations/review-read';

export const GET = withAuth<{ id: string; revisionNo: string }>(
  { permission: 'evaluation.view' },
  async (_request, ctx, { id, revisionNo }) => {
    if (!/^\d{1,6}$/.test(revisionNo)) throw new AppError('NOT_FOUND');
    return Response.json({ data: await getRevision(prisma, ctx, id, Number(revisionNo)) });
  },
);
