import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { createVersion } from '@/modules/templates/versions';

export const POST = withAuth<{ id: string }>(
  { permission: 'template.edit' },
  async (_r, ctx, { id }) => Response.json(await createVersion(prisma, ctx, id), { status: 201 }),
);
