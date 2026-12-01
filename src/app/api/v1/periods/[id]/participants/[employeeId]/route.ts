import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { removeParticipant } from '@/modules/periods/setup';

export const DELETE = withAuth<{ id: string; employeeId: string }>(
  { permission: 'period.edit' },
  async (_r, ctx, { id, employeeId }) => {
    await removeParticipant(prisma, ctx, id, employeeId);
    return new Response(null, { status: 204 });
  },
);
