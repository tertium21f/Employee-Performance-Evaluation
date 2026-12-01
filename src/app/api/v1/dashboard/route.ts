import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import { getDashboard } from '@/modules/reports/dashboard';

export const GET = withAuth({ permission: 'dashboard.view' }, async (request, ctx) =>
  Response.json({
    data: await getDashboard(prisma, ctx, searchParamsToObject(new URL(request.url).searchParams)),
  }),
);
