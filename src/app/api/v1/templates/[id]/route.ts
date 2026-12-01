import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { deleteTemplate, getTemplate, updateTemplate } from '@/modules/templates/templates';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'template.view' }, async (_r, _c, { id }) =>
  Response.json({ data: await getTemplate(prisma, id) }),
);

export const PATCH = withAuth<Params>(
  { permission: 'template.edit' },
  async (request, ctx, { id }) => {
    await updateTemplate(prisma, ctx, id, await parseJson(request, z.unknown()));
    return Response.json({ data: await getTemplate(prisma, id) });
  },
);

export const DELETE = withAuth<Params>(
  { permission: 'template.delete' },
  async (_r, ctx, { id }) => {
    await deleteTemplate(prisma, ctx, id);
    return new Response(null, { status: 204 });
  },
);
