import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseInput } from '@/lib/errors';
import { parseJson } from '@/lib/http';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import { createTemplate, listTemplates, listTemplatesQuery } from '@/modules/templates/templates';

export const GET = withAuth({ permission: 'template.view' }, async (request) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(listTemplatesQuery, raw);
  const { items, total } = await listTemplates(prisma, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth({ permission: 'template.create' }, async (request, ctx) => {
  const created = await createTemplate(prisma, ctx, await parseJson(request, z.unknown()));
  return Response.json(created, { status: 201 });
});
