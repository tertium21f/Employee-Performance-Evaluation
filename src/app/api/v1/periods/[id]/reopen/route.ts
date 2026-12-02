import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { reopenPeriod } from '@/modules/periods/lifecycle';

export const POST = withAuth<{ id: string }>(
  { permission: 'period.manage' },
  async (request, ctx, { id }) => {
    await reopenPeriod(prisma, ctx, id, await parseJson(request, z.unknown()));
    return new Response(null, { status: 204 });
  },
);
