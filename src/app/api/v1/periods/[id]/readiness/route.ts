import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { getPeriod } from '@/modules/periods/periods';
import { checkReadiness } from '@/modules/periods/readiness';

export const GET = withAuth<{ id: string }>(
  { permission: 'period.view' },
  async (_r, _c, { id }) => {
    await getPeriod(prisma, id);
    return Response.json({ data: await checkReadiness(prisma, id) });
  },
);
