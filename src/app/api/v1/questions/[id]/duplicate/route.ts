import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { duplicateQuestion } from '@/modules/questions/service';

export const POST = withAuth<{ id: string }>(
  { permission: 'question.create' },
  async (_r, ctx, { id }) => {
    const { id: copyId } = await duplicateQuestion(prisma, ctx, id);
    return Response.json({ id: copyId }, { status: 201 });
  },
);
