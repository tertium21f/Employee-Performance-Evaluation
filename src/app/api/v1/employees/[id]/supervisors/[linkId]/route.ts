import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { endSupervision } from '@/modules/organization/supervisors';

export const DELETE = withAuth<{ id: string; linkId: string }>(
  { permission: 'employee.edit' },
  async (request, ctx, { linkId }) => {
    const reason = new URL(request.url).searchParams.get('reason') ?? undefined;
    await endSupervision(prisma, ctx, linkId, reason);
    return new Response(null, { status: 204 });
  },
);
