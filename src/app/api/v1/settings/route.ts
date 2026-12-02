import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { getSettingsView, updateSettings } from '@/modules/settings/admin';

export const GET = withAuth({ permission: 'settings.view' }, async () =>
  Response.json({ data: await getSettingsView(prisma) }),
);

export const PUT = withAuth({ permission: 'settings.edit' }, async (request, ctx) =>
  Response.json({
    data: await updateSettings(prisma, ctx, await parseJson(request, z.unknown())),
  }),
);
