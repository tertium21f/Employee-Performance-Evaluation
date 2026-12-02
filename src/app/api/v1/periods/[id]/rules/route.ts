import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { listRules, replaceRules } from '@/modules/periods/setup';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'period.view' }, async (_r, _c, { id }) =>
  Response.json({ data: await listRules(prisma, id) }),
);

export const PUT = withAuth<Params>({ permission: 'period.edit' }, async (request, ctx, { id }) =>
  Response.json({
    data: await replaceRules(prisma, ctx, id, await parseJson(request, z.unknown())),
  }),
);
