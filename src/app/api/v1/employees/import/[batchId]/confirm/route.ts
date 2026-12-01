import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { confirmImport } from '@/modules/organization/import/service';

export const POST = withAuth<{ batchId: string }>(
  { permission: 'employee.import' },
  async (_r, ctx, { batchId }) =>
    Response.json({ data: await confirmImport(prisma, ctx, batchId) }),
);
