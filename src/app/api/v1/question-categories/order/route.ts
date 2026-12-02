import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { reorderCategories } from '@/modules/questions/categories';

export const PUT = withAuth({ permission: 'question_category.edit' }, async (request, ctx) => {
  await reorderCategories(prisma, ctx, await parseJson(request, z.unknown()));
  return new Response(null, { status: 204 });
});
