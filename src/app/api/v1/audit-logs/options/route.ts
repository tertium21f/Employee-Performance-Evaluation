import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { auditOptions } from '@/modules/audit/read';

export const GET = withAuth({ permission: 'audit.view' }, async () =>
  Response.json({ data: await auditOptions(prisma) }),
);
