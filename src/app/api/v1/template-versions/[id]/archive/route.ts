import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { archiveVersion } from '@/modules/templates/publish';

export const POST = withAuth<{ id: string }>(
  { permission: 'template.publish' },
  async (request, ctx, { id }) => {
    await archiveVersion(prisma, ctx, id, await parseJson(request, z.unknown()));
    return new Response(null, { status: 204 });
  },
);
