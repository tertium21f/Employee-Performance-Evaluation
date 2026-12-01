import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { cancelAssignment } from '@/modules/assignments/service';

export const POST = withAuth<{ id: string }>(
  { permission: 'assignment.manage' },
  async (request, ctx, { id }) => {
    await cancelAssignment(prisma, ctx, id, await parseJson(request, z.unknown()));
    return new Response(null, { status: 204 });
  },
);
