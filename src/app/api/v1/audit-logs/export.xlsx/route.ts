import { prisma } from '@/lib/db';
import { bangkokDateOf } from '@/lib/dates';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import { exportAuditLogs } from '@/modules/audit/export';

export const GET = withAuth({ permission: 'audit.export' }, async (request, ctx) => {
  const { bytes } = await exportAuditLogs(
    prisma,
    ctx,
    searchParamsToObject(new URL(request.url).searchParams),
  );
  const day = bangkokDateOf(new Date()).replaceAll('-', '');
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="audit-log-${day}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
});
