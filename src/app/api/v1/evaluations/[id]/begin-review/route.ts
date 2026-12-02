import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { beginReview } from '@/modules/evaluations/review';

/** U3: called by the review page on open; a no-op unless the assigned approver opens a SUBMITTED document. */
export const POST = withAuth<{ id: string }>(
  { permission: 'evaluation.approve' },
  async (_request, ctx, { id }) => Response.json({ data: await beginReview(prisma, ctx, id) }),
);
