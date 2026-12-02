import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import { runReport } from '@/modules/reports/run';

export const GET = withAuth<{ type: string }>(
  { permission: 'report.view' },
  async (request, ctx, { type }) =>
    Response.json({
      data: await runReport(
        prisma,
        ctx,
        type,
        searchParamsToObject(new URL(request.url).searchParams),
      ),
    }),
);
