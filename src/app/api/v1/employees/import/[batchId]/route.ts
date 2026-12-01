import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { getImportPreview } from '@/modules/organization/import/service';

export const GET = withAuth<{ batchId: string }>(
  { permission: 'employee.import' },
  async (_r, ctx, { batchId }) =>
    Response.json({ data: await getImportPreview(prisma, ctx, batchId) }),
);
