import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { deleteDraft, getVersion } from '@/modules/templates/versions';
import { withIssues } from '@/modules/templates/view';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'template.view' }, async (_r, _c, { id }) =>
  Response.json({ data: withIssues(await getVersion(prisma, id)) }),
);

export const DELETE = withAuth<Params>(
  { permission: 'template.delete' },
  async (_r, ctx, { id }) => {
    await deleteDraft(prisma, ctx, id);
    return new Response(null, { status: 204 });
  },
);
