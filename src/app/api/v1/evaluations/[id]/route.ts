import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { getEvaluationForm } from '@/modules/evaluations/read';

export const GET = withAuth<{ id: string }>(
  { permission: 'evaluation.view' },
  async (_r, ctx, { id }) => Response.json({ data: await getEvaluationForm(prisma, ctx, id) }),
);
