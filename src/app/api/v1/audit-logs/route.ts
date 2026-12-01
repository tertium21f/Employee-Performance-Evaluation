import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import { listAuditLogs } from '@/modules/audit/read';

/** Read-only: there is deliberately no write, update or delete endpoint for audit logs (Requirements §8). */
export const GET = withAuth({ permission: 'audit.view' }, async (request) => {
  const { items, total, page, pageSize } = await listAuditLogs(
    prisma,
    searchParamsToObject(new URL(request.url).searchParams),
  );
  return Response.json({ data: items, meta: { page, pageSize, total } });
});
