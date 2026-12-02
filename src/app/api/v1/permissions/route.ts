import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';

export const GET = withAuth({ permission: 'role.view' }, async () =>
  Response.json({
    data: await prisma.permission.findMany({
      select: { code: true, module: true, action: true, description: true },
      orderBy: [{ module: 'asc' }, { action: 'asc' }],
    }),
  }),
);
