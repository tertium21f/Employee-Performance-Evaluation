import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { duplicateTemplate } from '@/modules/templates/templates';

export const POST = withAuth<{ id: string }>(
  { permission: 'template.create' },
  async (_r, ctx, { id }) =>
    Response.json(await duplicateTemplate(prisma, ctx, id), { status: 201 }),
);
