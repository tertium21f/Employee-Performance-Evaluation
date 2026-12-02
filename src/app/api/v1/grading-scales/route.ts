import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { getGradingScale } from '@/modules/grading/admin';

export const GET = withAuth({ permission: 'grading.view' }, async () =>
  Response.json({ data: await getGradingScale(prisma) }),
);
