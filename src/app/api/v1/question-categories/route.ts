import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseInput } from '@/lib/errors';
import { parseJson } from '@/lib/http';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import {
  createCategory,
  listCategories,
  listCategoriesQuery,
} from '@/modules/questions/categories';

export const GET = withAuth({ permission: 'question_category.view' }, async (request) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(listCategoriesQuery, raw);
  const { items, total } = await listCategories(prisma, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth({ permission: 'question_category.create' }, async (request, ctx) => {
  const { id } = await createCategory(prisma, ctx, await parseJson(request, z.unknown()));
  return Response.json({ id }, { status: 201 });
});
