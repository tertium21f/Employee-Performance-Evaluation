import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { saveDraftContent } from '@/modules/templates/versions';
import { withIssues } from '@/modules/templates/view';

export const PUT = withAuth<{ id: string }>(
  { permission: 'template.edit' },
  async (request, ctx, { id }) => {
    const v = await saveDraftContent(prisma, ctx, id, await parseJson(request, z.unknown()));
    return Response.json({ data: withIssues(v) });
  },
);
