import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { loadFilterOptions } from '@/modules/reports/facts';

export const GET = withAuth({ permission: 'dashboard.view' }, async (_request, ctx) =>
  Response.json({ data: await loadFilterOptions(prisma, ctx) }),
);
