import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { readEvaluationPhoto } from '@/modules/evaluations/read';

/** The evaluated employee's photo, for anyone who may open the evaluation (evaluators lack employee.view). */
export const GET = withAuth<{ id: string }>(
  { permission: 'evaluation.view' },
  async (_r, ctx, { id }) => {
    const bytes = await readEvaluationPhoto(prisma, ctx, id);
    return new Response(Buffer.from(bytes), {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
);
