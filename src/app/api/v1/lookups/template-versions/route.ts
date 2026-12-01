import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';

/** Published template versions, for period rules and assignment overrides. */
export const GET = withAuth({ permission: 'period.view' }, async () => {
  const rows = await prisma.templateVersion.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: [{ template: { code: 'asc' } }, { versionNo: 'desc' }],
    select: { id: true, versionNo: true, template: { select: { code: true, name: true } } },
  });
  return Response.json({
    data: rows.map((r) => ({
      id: r.id,
      versionNo: r.versionNo,
      templateCode: r.template.code,
      templateName: r.template.name,
    })),
  });
});
